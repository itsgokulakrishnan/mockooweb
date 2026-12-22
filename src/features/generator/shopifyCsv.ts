import type { GeneratedMockup } from './model'
import { safePart } from './model'

const headers = [
 'Handle','Title','Body (HTML)','Vendor','Product Category','Type','Tags','Published',
 'Option1 Name','Option1 Value','Option1 Linked To','Option2 Name','Option2 Value','Option2 Linked To','Option3 Name','Option3 Value','Option3 Linked To',
 'Variant SKU','Variant Grams','Variant Inventory Tracker','Variant Inventory Qty','Variant Inventory Policy','Variant Fulfillment Service','Variant Price','Variant Compare At Price',
 'Variant Requires Shipping','Variant Taxable','Unit Price Total Measure','Unit Price Total Measure Unit','Unit Price Base Measure','Unit Price Base Measure Unit',
 'Variant Barcode','Image Src','Image Position','Image Alt Text','Gift Card','SEO Title','SEO Description',
 'Google Shopping / Google Product Category','Google Shopping / Gender','Google Shopping / Age Group','Google Shopping / MPN','Google Shopping / AdWords Grouping','Google Shopping / AdWords Labels',
 'Google Shopping / Condition','Google Shopping / Custom Product','Google Shopping / Custom Label 0','Google Shopping / Custom Label 1','Google Shopping / Custom Label 2','Google Shopping / Custom Label 3','Google Shopping / Custom Label 4','Google Shopping / Custom Label 5',
 'Variant Image','Variant Weight Unit','Variant Tax Code','Cost per item','Included / United States','Price / United States','Compare At Price / United States',
 'Included / International','Price / International','Compare At Price / International','Status'
]

type ExportProduct = { handle: string; outputs: GeneratedMockup[] }

function quote(value: string) {
 return `"${value.replaceAll('"','""')}"`
}

function handlePart(value: string) {
 return safePart(value).toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'') || 'product'
}

export function createShopifyExport(outputs: GeneratedMockup[]) {
 if (!outputs.length) throw new Error('Generate at least one mockup before exporting a Shopify CSV.')

 const products = new Map<string, ExportProduct>()
 const handles = new Set<string>()
 for (const output of outputs) {
  const id = output.product
   ? `product:${output.product.storeDomain}:${output.product.productId}`
   : `artwork:${output.artworkId}`
  let product = products.get(id)
  if (!product) {
   const handleId = output.product
    ? `${output.product.storeDomain}-${output.product.productId}`
    : output.artworkId
   const baseHandle = `mockoo-${handlePart(handleId)}`
   let handle = baseHandle, duplicate = 2
   while (handles.has(handle)) handle = `${baseHandle}-${duplicate++}`
   handles.add(handle)
   product = { handle, outputs: [] }
   products.set(id, product)
  }
  product.outputs.push(output)
 }

 const usedPaths = new Set<string>()
 const artworkFolders = new Map<string,string>()
 const usedFolders = new Set<string>()
 const rows: string[][] = [headers]
 const files: { name: string; blob: GeneratedMockup['blob'] }[] = []
 for (const product of products.values()) {
  const first = product.outputs[0]
  const title = first.artworkName
  for (const [index, output] of product.outputs.entries()) {
   let folder = artworkFolders.get(output.artworkId)
   if (!folder) {
    const base = safePart(output.artworkName)
    folder = base
    let duplicate = 2
    while (usedFolders.has(folder)) folder = `${base}-${duplicate++}`
    usedFolders.add(folder)
    artworkFolders.set(output.artworkId, folder)
   }
   const base = safePart(output.filename)
   let name = `artworks/${folder}/${base}`
   let duplicate = 2
   while (usedPaths.has(name)) {
    name = `mockups/${product.handle}/${base.replace(/(\.[^.]+)?$/, `-${duplicate++}$1`)}`
   }
   usedPaths.add(name)
   files.push({ name, blob: output.blob })

   const row = Array(headers.length).fill('')
   const set = (header: string, value: string) => { row[headers.indexOf(header)] = value }
   set('Handle', product.handle)
   set('Image Position', String(index + 1))
   set('Image Alt Text', `${title} mockup - ${output.templateName}`)
   if (index === 0) {
    set('Title', title)
    set('Published', 'FALSE')
    set('Option1 Name', 'Title')
    set('Option1 Value', 'Default Title')
    set('Variant SKU', '')
    set('Variant Inventory Policy', 'deny')
    set('Variant Fulfillment Service', 'manual')
    set('Variant Price', '')
    set('Variant Compare At Price', '')
    set('Gift Card', 'FALSE')
    set('SEO Title', title)
    set('Status', 'draft')
   }
   rows.push(row)
  }
 }

 return {
  csv: `\uFEFF${rows.map(row => row.map(quote).join(',')).join('\r\n')}\r\n`,
  files
 }
}
