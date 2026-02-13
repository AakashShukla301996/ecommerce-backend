import { catchAsyncError } from "../../utils/catchAsyncError.js";
import { AppError } from "../../utils/AppError.js";
import { cartModel } from "../../../Database/models/cart.model.js";
import { productModel } from "../../../Database/models/product.model.js";
import { orderModel } from "../../../Database/models/order.model.js";
import { userModel } from "../../../Database/models/user.model.js";

import Stripe from "stripe";
import Redis from "ioredis";

const stripe = "";
const redis = new Redis({
  // default connection localhost:6379, adjust accordingly if necessary
  // no password and other settings assumed
  connectTimeout: 2000,
});

async function ensureIndexes() {
  // Ensure index on userId for faster queries in getSpecificOrder and getAllOrders
  await orderModel.collection.createIndex({ userId: 1 });
  // Also an index on cartItem.productId can speed up populate queries if frequent
  await orderModel.collection.createIndex({ "cartItem.productId": 1 });
}
ensureIndexes().catch(() => {});

const createCashOrder = catchAsyncError(async (req, res, next) => {
  let cart = await cartModel.findById(req.params.id);

  // console.log(cart);
  let totalOrderPrice = cart.totalPriceAfterDiscount
    ? cart.totalPriceAfterDiscount
    : cart.totalPrice;

  console.log(cart.cartItem);
  const order = new orderModel({
    userId: req.user._id,
    cartItem: cart.cartItem,
    totalOrderPrice,
    shippingAddress: req.body.shippingAddress,
  });

  await order.save();

  // console.log(order);
  if (order) {
    let options = cart.cartItem.map((item) => ({
      updateOne: {
        filter: { _id: item.productId },
        update: { $inc: { quantity: -item.quantity, sold: item.quantity } },
      },
    }));

    await productModel.bulkWrite(options);

    await cartModel.findByIdAndDelete(req.params.id);
    // Invalidate cached orders list for this user and global
    await redis.del(`orders:user:${req.user._id.toString()}`);
    await redis.del(`orders:all`);

    return res.status(201).json({ message: "success", order });
  } else {
    next(new AppError("Error in cart ID", 404));
  }
});

const getSpecificOrder = catchAsyncError(async (req, res, next) => {
  const cacheKey = `orders:user:${req.user._id.toString()}`;
  let cached = await redis.get(cacheKey);
  if (cached) {
    const order = JSON.parse(cached);
    return res.status(200).json({ message: "success", order });
  }

  let order = await orderModel
    .findOne({ userId: req.user._id })
    .populate("cartItem.productId");

  if (!order) {
    // Return empty response same format for backward compatibility
    return res.status(200).json({ message: "success", order: null });
  }

  // Cache with TTL 60 seconds
  await redis.set(cacheKey, JSON.stringify(order), "EX", 60);

  res.status(200).json({ message: "success", order });
});

const getAllOrders = catchAsyncError(async (req, res, next) => {
  const cacheKey = `orders:all`;

  let cached = await redis.get(cacheKey);
  if (cached) {
    const orders = JSON.parse(cached);
    return res.status(200).json({ message: "success", orders });
  }

  let orders = await orderModel.find({}).populate("cartItem.productId");

  await redis.set(cacheKey, JSON.stringify(orders), "EX", 60);

  res.status(200).json({ message: "success", orders });
});

const createCheckOutSession = catchAsyncError(async (req, res, next) => {
  let cart = await cartModel.findById(req.params.id);
  if(!cart) return next(new AppError("Cart was not found",404))

  console.log(cart);

  // console.log(cart);
  let totalOrderPrice = cart.totalPriceAfterDiscount
    ? cart.totalPriceAfterDiscount
    : cart.totalPrice;

  let sessions = await stripe.checkout.sessions.create({
    line_items: [
      {
        price_data: {
          currency: "egp",
          unit_amount: totalOrderPrice * 100,
          product_data: {
            name: req.user.name,
          },
        },
        quantity: 1,
      },
    ],
    mode: "payment",
    success_url: "https://github.com/AbdeIkader",
    cancel_url: "https://www.linkedin.com/in/abdelrahman-abdelkader-259781215/",
    customer_email: req.user.email,
    client_reference_id: req.params.id,
    metadata: req.body.shippingAddress,
  });

  res.json({ message: "success", sessions });
});

const createOnlineOrder = catchAsyncError(async (request, response) => {
  const sig = request.headers["stripe-signature"].toString();

  let event;

  try {
    event = stripe.webhooks.constructEvent(
      request.body,
      sig,
      ""
    );
  } catch (err) {
    return response.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Handle the event
  if (event.type == "checkout.session.completed") {
    // const checkoutSessionCompleted = event.data.object;
    card(event.data.object,response);

  } else {
    console.log(`Unhandled event type ${event.type}`);
  }
});

//https://ecommerce-backend-codv.onrender.com/api/v1/orders/checkOut/6536c48750fab46f309bb950


async function card (e,res){
  let cart = await cartModel.findById(e.client_reference_id);

  if(!cart) return new AppError("Cart was not found",404);

  let user = await userModel.findOne({email:e.customer_email});
  const order = new orderModel({
    userId: user._id,
    cartItem: cart.cartItem,
    totalOrderPrice : e.amount_total/100,
    shippingAddress: e.metadata.shippingAddress,
    paymentMethod:"card",
    isPaid:true,
    paidAt:Date.now()
  });

  await order.save();

  // console.log(order);
  if (order) {
    let options = cart.cartItem.map((item) => ({
      updateOne: {
        filter: { _id: item.productId },
        update: { $inc: { quantity: -item.quantity, sold: item.quantity } },
      },
    }));

    await productModel.bulkWrite(options);

    await cartModel.findOneAndDelete({userId: user._id});

    // Invalidate cached orders list for this user and global
    await redis.del(`orders:user:${user._id.toString()}`);
    await redis.del(`orders:all`);

    return res.status(201).json({ message: "success", order });
  } else {
    return new AppError("Error in cart ID", 404);
  }
}

export {
  createCashOrder,
  getSpecificOrder,
  getAllOrders,
  createCheckOutSession,
  createOnlineOrder,
};