import {
  ChainBlock,
  type IChainHeader,
  type IProductPrices,
} from "../src/offline/format/encode-prices.js";

export interface IExampleChain extends IChainHeader {
  products: IProductPrices[];
}

export function chainBlock({ products, ...header }: IExampleChain): ChainBlock {
  const block = new ChainBlock(header);

  products.forEach((product) => block.add(product));

  return block;
}
