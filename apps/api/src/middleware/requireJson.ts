import express from "express";

import {
  discoveryBase,
  discoveryPath,
  employersPath,
  exclusionsPath,
  industriesPath,
  integrationsPath,
  jobsPath,
  opportunitiesPath,
  runsPath,
} from "@outpost/contracts";

import { status } from "../utils/httpStatus";

export const requireJson = express.Router();

// These list endpoints have always ignored request bodies, including on HEAD.
requireJson.get([jobsPath, integrationsPath, exclusionsPath], (_req, _res, next) => next("router"));

requireJson.use(
  [
    jobsPath,
    integrationsPath,
    discoveryPath,
    discoveryBase,
    opportunitiesPath,
    employersPath,
    industriesPath,
  ],
  express.json({ limit: "512kb" }),
  (req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD") return next();
    if (
      req.originalUrl === runsPath &&
      req.method === "POST" &&
      !req.headers["transfer-encoding"] &&
      !Number(req.headers["content-length"])
    )
      return next();
    if (!req.is("application/json")) return res.sendStatus(status.unsupportedMediaType);
    next();
  },
);
