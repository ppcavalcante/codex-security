import express, { type Request, type Response } from "express";
import { exec } from "node:child_process";
import { choose } from "./ports.js";

type Incoming = Request;
function handler(input: Incoming, outgoing: Response) {
  const payload = choose(input);
  exec(payload.body.command);
  outgoing.send("accepted");
}
const app = express();
app.post("/fixture", handler);
