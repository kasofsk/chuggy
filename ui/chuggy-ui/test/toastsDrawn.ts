export interface ToastDrawn {
  readonly tone: string | null;
  readonly line: string | null;
}

export function toastsDrawn(): readonly ToastDrawn[] {
  return [...document.querySelectorAll(".toast")].map((toast) => ({
    tone: toast.getAttribute("data-tone"),
    line: toast.querySelector(".toast-line")?.textContent ?? null,
  }));
}
