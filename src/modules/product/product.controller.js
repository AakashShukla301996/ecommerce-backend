import slugify from "slugify";
import { catchAsyncError } from "../../utils/catchAsyncError.js";
import { AppError } from "../../utils/AppError.js";
import { deleteOne } from "../../handlers/factor.js";
import { productModel } from "./../../../Database/models/product.model.js";
import { ApiFeatures } from "../../utils/ApiFeatures.js";

const addProduct = catchAsyncError(async (req, res, next) => {
  // console.log(req.files);
  req.body.imgCover = req.files.imgCover[0].filename;
  req.body.images = req.files.images.map((ele) => ele.filename);

  // console.log(req.body.imgCover, req.body.images);
  req.body.slug = slugify(req.body.title);
  const addProduct = new productModel(req.body);
  await addProduct.save();

  res.status(201).json({ message: "success", addProduct });
});

const getAllProducts = catchAsyncError(async (req, res, next) => {
  // Validation for inputs
  const { category, minPrice, maxPrice, page, limit, search } = req.query;

  // Build filter object separately to use with mongoose find()
  const filters = {};

  if (category) {
    filters.category = category;
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    filters.price = {};
    if (minPrice !== undefined) {
      const min = parseFloat(minPrice);
      if (isNaN(min) || min < 0) {
        return next(new AppError("Invalid minPrice query parameter", 400));
      }
      filters.price.$gte = min;
    }
    if (maxPrice !== undefined) {
      const max = parseFloat(maxPrice);
      if (isNaN(max) || max < 0) {
        return next(new AppError("Invalid maxPrice query parameter", 400));
      }
      filters.price.$lte = max;
    }
    // Remove price filter if no valid bounds
    if (Object.keys(filters.price).length === 0) {
      delete filters.price;
    }
  }

  let mongooseQuery = productModel.find(filters);

  // Search based on 'search' parameter in title (case-insensitive)
  if (search) {
    mongooseQuery = mongooseQuery.find({
      title: { $regex: search, $options: "i" },
    });
  }

  // Pagination defaults
  const parsedPage = parseInt(page, 10);
  const parsedLimit = parseInt(limit, 10);

  const currentPage = !isNaN(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const perPage = !isNaN(parsedLimit) && parsedLimit > 0 ? parsedLimit : 10;

  const skip = (currentPage - 1) * perPage;

  mongooseQuery = mongooseQuery.skip(skip).limit(perPage);

  const getAllProducts = await mongooseQuery;

  // For backward compatibility we keep the response fields similar, adding a page key
  res.status(201).json({ page: currentPage, message: "success", getAllProducts });
});

const getSpecificProduct = catchAsyncError(async (req, res, next) => {
  const { id } = req.params;
  const getSpecificProduct = await productModel.findByIdAndUpdate(id);
  res.status(201).json({ message: "success", getSpecificProduct });
});

const updateProduct = catchAsyncError(async (req, res, next) => {
  const { id } = req.params;
  if (req.body.title) {
    req.body.slug = slugify(req.body.title);
  }
  const updateProduct = await productModel.findByIdAndUpdate(id, req.body, {
    new: true,
  });

  updateProduct && res.status(201).json({ message: "success", updateProduct });

  !updateProduct && next(new AppError("Product was not found", 404));
});

const deleteProduct = deleteOne(productModel, "Product");
export {
  addProduct,
  getAllProducts,
  getSpecificProduct,
  updateProduct,
  deleteProduct,
};