export function clean(value) {
  return String(value ?? '').trim();
}

export function normalizeEmail(value) {
  return clean(value).toLowerCase();
}

export function titleCase(value) {
  return clean(value).replace(/\w\S*/g, (word) => {
    return word[0].toUpperCase() + word.slice(1).toLowerCase();
  });
}
