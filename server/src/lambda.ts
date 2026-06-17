/**
 * LAMBDA HANDLER
 * --------------
 * Wraps the same Express `app` so it runs inside AWS Lambda behind API Gateway.
 * `@codegenie/serverless-express` translates the API Gateway event into a normal
 * Express request and the Express response back into an API Gateway response —
 * so every route we wrote works unchanged, no rewrite needed.
 */
import serverlessExpress from "@codegenie/serverless-express";
import { app } from "./app.js";

export const handler = serverlessExpress({ app });
