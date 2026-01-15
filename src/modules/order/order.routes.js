import express from "express";
// import { validate } from "../../middlewares/validate.js";

import { allowedTo, protectedRoutes } from "../auth/auth.controller.js";
import * as order from "../order/order.controller.js"
const orderRouter = express.Router();

orderRouter
  .route("/:id")
  .post(
    protectedRoutes,
    allowedTo("user"),
    order.createCashOrder
  )
orderRouter
  .route("/")
  .get(
    protectedRoutes,
    allowedTo("user"),
    order.getSpecificOrder
  )

orderRouter.post('/checkOut/:id' ,protectedRoutes, allowedTo("user"),order.createCheckOutSession)

orderRouter.get('/all', (req, res, next) => {
  // Extract page and limit from query params with defaults
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 20;

  // Attach pagination params to request object
  req.pagination = { page, limit };
  next();
}, order.getAllOrders)

export default orderRouter;