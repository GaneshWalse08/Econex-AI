/** Uniform success envelope: { success, data, meta }. */
export function ok(res, data, meta = undefined, status = 200) {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  return res.status(status).json(body);
}
