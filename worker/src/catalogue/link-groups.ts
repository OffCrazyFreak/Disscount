import type pg from "pg";

/** One spelling for a pair, whichever key comes first. */
export function pairKey(a: string, b: string): string {
  return [a, b].sort().join("\t");
}

interface ILinkReason {
  method: "owner" | "builder" | "rule";
  score: number | null;
  fromDay: string;
  note: string | null;
}

/** Which keys are one product now, kept in step with catalogue.product_link while a run adds and ends links. */
export class LinkGroups {
  private constructor(
    private readonly client: pg.PoolClient,
    private readonly mains: Map<string, string>,
    private readonly apart: Set<string>,
  ) {}

  static async load(
    client: pg.PoolClient,
    apart: Set<string>,
  ): Promise<LinkGroups> {
    const { rows } = await client.query<{
      member_key: string;
      product_key: string;
    }>("SELECT member_key, product_key FROM catalogue.current_link");

    return new LinkGroups(
      client,
      new Map(rows.map((row) => [row.member_key, row.product_key])),
      apart,
    );
  }

  mainOf(key: string): string {
    return this.mains.get(key) ?? key;
  }

  isMember(key: string): boolean {
    return this.mains.has(key);
  }

  /** The members and then their main key, the order the chain trigger needs when they all move. */
  groupOf(key: string): string[] {
    const main = this.mainOf(key);
    const members = [...this.mains]
      .filter(([, m]) => m === main)
      .map(([member]) => member);

    return [...members, main];
  }

  /** Links the keys to the product's main key and returns how many, or null when a pair among them is called apart. */
  async join(
    keys: string[],
    product: string,
    reason: ILinkReason,
  ): Promise<number | null> {
    const main = this.mainOf(product);
    const staying = this.groupOf(main);

    if (keys.some((a) => staying.some((b) => this.apart.has(pairKey(a, b))))) {
      return null;
    }

    for (const key of keys) {
      await this.client.query(
        `INSERT INTO catalogue.product_link (member_key, product_key, method, score, from_day, note)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [key, main, reason.method, reason.score, reason.fromDay, reason.note],
      );
      this.mains.set(key, main);
    }

    return keys.length;
  }

  async end(member: string, note: string) {
    await this.client.query(
      `INSERT INTO catalogue.product_link (member_key, product_key, method, from_day, note)
       VALUES ($1, $1, 'builder', current_date, $2)`,
      [member, note],
    );
    this.mains.delete(member);
  }
}
