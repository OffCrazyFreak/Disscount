interface INetworkInformation {
  saveData?: boolean;
}

/** Whether the person asked the browser to use less data. */
export function wantsToSaveData(): boolean {
  const connection = (
    navigator as Navigator & { connection?: INetworkInformation }
  ).connection;

  return connection?.saveData === true;
}
