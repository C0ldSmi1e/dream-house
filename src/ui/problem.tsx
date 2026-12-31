export function Problem({ retry }: { retry?: { message: string; again: () => void } }) {
  return retry && <p role="alert">{retry.message} <button onClick={retry.again}>Try again</button></p>;
}
