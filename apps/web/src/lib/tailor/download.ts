export function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

export const fileName = (text: string) => `${text.replace(/[^\w]+/g, "-").replace(/^-+|-+$/g, "")}-resume`;
