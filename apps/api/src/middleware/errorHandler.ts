import type { ErrorRequestHandler } from "express";

import { status } from "../utils/httpStatus";

export const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  res.sendStatus(error.expose ? error.status : status.internalServerError);
};
