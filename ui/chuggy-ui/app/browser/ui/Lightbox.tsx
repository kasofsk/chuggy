import { useState } from "react";
import type { ReactNode } from "react";

import { Dialog } from "./Dialog.tsx";

export function Lightbox(props: {
  readonly src: string;
  readonly alt: string;
  readonly className: string;
}): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      title={props.alt}
      size="image"
      triggerBare
      trigger={
        <img className={props.className} src={props.src} alt={props.alt} />
      }
      open={open}
      onOpenChange={setOpen}
    >
      <img
        className="block max-h-(--height-image-opened) min-h-0 max-w-full shrink self-center object-contain"
        src={props.src}
        alt={props.alt}
      />
    </Dialog>
  );
}
