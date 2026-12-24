// Written from the format's description, apart from the encoder, so a mistake in one shows up here.
interface IDecodedChain {
  code: string;
  date: string;
  stores: string[];
}

export function decodePrices(bytes: Uint8Array): string[] {
  let at = 0;

  function whole() {
    let value = 0;
    let scale = 1;
    let byte;

    do {
      byte = bytes[at++]!;
      value += (byte & 127) * scale;
      scale *= 128;
    } while (byte > 127);

    return value;
  }

  function signed(folded: number) {
    return folded % 2 === 1 ? -(folded + 1) / 2 : folded / 2;
  }

  function wholes(count: number) {
    return Array.from({ length: count }, whole);
  }

  function steps(count: number) {
    let sum = 0;

    return wholes(count).map((step) => (sum += step));
  }

  function raw(count: number) {
    return bytes.subarray(at, (at += count));
  }

  const { chains } = JSON.parse(new TextDecoder().decode(raw(whole()))) as {
    chains: IDecodedChain[];
  };
  const lines: string[] = [];

  for (const { code, date, stores } of chains) {
    const products = whole();
    const rowBytes = Math.ceil(stores.length / 8);
    const ids = steps(products);
    const prices = wholes(products);
    const specials = wholes(products);
    const sold = raw(products * rowBytes);
    const differs = raw(products * rowBytes);
    const found: { id: number; store: string; price: number; code: number }[] =
      [];

    ids.forEach((id, n) =>
      stores.forEach((store, slot) => {
        const byte = n * rowBytes + Math.floor(slot / 8);
        const bit = 2 ** (7 - (slot % 8));

        if (!(sold[byte]! & bit)) return;

        const step = differs[byte]! & bit ? signed(whole()) : 0;

        found.push({
          id,
          store,
          price: prices[n]! + step,
          code: specials[n]!,
        });
      }),
    );

    const others = whole();
    const positions = steps(others);

    positions.forEach((position) => (found[position]!.code = whole()));

    for (const { id, store, price, code: special } of found) {
      const shown = special === 0 ? "-" : price + signed(special - 1);

      lines.push(`${code} ${date} ${store} ${id} ${price} ${shown}`);
    }
  }

  if (at !== bytes.length) throw new Error("bytes left over");

  return lines;
}
