import express from "express";
import { dbConnection } from "./Database/dbConnection.js";
import { bootstrap } from "./src/bootstrap.js";
import dotenv from "dotenv";
import morgan from "morgan";
import cors from 'cors'
import { createOnlineOrder } from "./src/modules/order/order.controller.js";

dotenv.config();
const app = express();
app.use(cors())

const port = 3000;

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 1000;

async function retryHandler(req, res) {
  let attempts = 0;
  while (attempts < MAX_RETRIES) {
    try {
      await createOnlineOrder(req, res);
      return;
    } catch (error) {
      attempts++;
      if (attempts >= MAX_RETRIES) {
        return res.status(500).send({ error: "Webhook processing failed after retries." });
      }
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
}

app.post('/webhook', express.raw({type: 'application/json'}), retryHandler);
app.use(express.json());
app.use(morgan("dev"));
app.use(express.static("uploads"));

bootstrap(app);
dbConnection();
app.listen(process.env.PORT || port, () => console.log(`Example app listening on port ${port}!`));