import express from "express";
import { exec } from "node:child_process";
import { middleware, choose } from "./middleware.js";

const app = express();
function handler(req, res) {
  const chosen = choose(process.env.FIXTURE);
  exec(chosen);
  res.send("ok");
}
app.get("/fixture", middleware, handler);
