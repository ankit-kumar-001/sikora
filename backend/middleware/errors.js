export function notFound(req, res) {
  res.status(404).json({ message: 'API endpoint not found.' });
}

export function handleError(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const status = error.status || 500;

  if (status >= 500) {
    console.error(error);
  }

  return res.status(status).json({
    message: error.message || 'Something went wrong on the server.',
  });
}
