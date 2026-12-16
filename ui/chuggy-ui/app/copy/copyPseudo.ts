import { FluentBundle } from "@fluent/bundle";

import { copyCatalogAdded } from "./copyBundle.ts";

export const copyPseudoLocale = "en-x-pseudo";

const copyPseudoPlain = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const copyPseudoAccented = [
  ..."ȦƁƇḒḖƑƓĦĪĴĶĿḾȠǾƤɊŘŞŦŬṼẆẊẎẐȧƀƈḓḗƒɠħīĵķŀḿƞǿƥɋřşŧŭṽẇẋẏẑ",
];

export function copyPseudoText(text: string): string {
  return [...text]
    .map((letter) => {
      const at = copyPseudoPlain.indexOf(letter);
      if (at < 0) return letter;
      const accented = copyPseudoAccented[at] ?? letter;
      return "AEIOUaeiou".includes(letter) ? accented + accented : accented;
    })
    .join("");
}

class CopyPseudoBundle extends FluentBundle {
  override formatPattern(
    ...given: Parameters<FluentBundle["formatPattern"]>
  ): string {
    return `[${super.formatPattern(...given)}]`;
  }
}

export function copyPseudoBundleOf(base: readonly string[]): FluentBundle {
  return copyCatalogAdded(
    new CopyPseudoBundle(copyPseudoLocale, {
      useIsolating: false,
      transform: copyPseudoText,
    }),
    base,
  );
}
