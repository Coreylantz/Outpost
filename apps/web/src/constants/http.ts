export const jsonHeaders = { "Content-Type": "application/json" };
export const httpStatus = {
  created: 201,
  accepted: 202,
  conflict: 409,
  unprocessable: 422,
  tooManyRequests: 429,
} as const;
