// Ger hela adressen till en fil i appen, var den än efterfrågas: arbetarna ligger i en egen mapp
export const appUrl = (path: string) => new URL("../" + path, import.meta.url).href;
