export function respond(res, status, body) {
  return res.status(status).json(body);
}
