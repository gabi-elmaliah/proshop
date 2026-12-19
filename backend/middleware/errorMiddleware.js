export class AuthError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.status = code === 'FORBIDDEN' ? 403 : 401;
  }
}

const notFound = (req, res, next) => {
  res.status(404);
  next(new Error(`Not Found - ${req.originalUrl}`));
};

const errorHandler = (err, req, res, next) => {
  const isAuthError = err instanceof AuthError;
  const status = isAuthError ? err.status : (res.statusCode === 200 ? 500 : res.statusCode);
  res.status(status).json({
    message: err.message,
    code: isAuthError ? err.code : undefined,
    stack: process.env.NODE_ENV === 'production' ? null : err.stack,
  });
};

export { notFound, errorHandler };
