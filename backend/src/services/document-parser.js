export async function extractStructured(imagePath, docType = 'image') {
  return {
    text: `Structured extraction placeholder for ${docType}: ${imagePath}`,
    tables: [],
    layout: { docType }
  };
}

export async function parseDocument(filePath) {
  return {
    extracted: await extractStructured(filePath, 'document'),
    tables: [],
    text: `Document placeholder for ${filePath}`
  };
}
