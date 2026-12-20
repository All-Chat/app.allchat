/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from 'next/server'
import { ownedByUser } from '@/lib/catalogue-owner'
import mongoose from 'mongoose'
import { getServerSession } from 'next-auth'

import { connectDB } from '@/lib/mongodb'
import { authOptions } from '@/lib/auth'
import User from '@/models/User'
import Product from '@/models/Product'
import { pushProductsToMeta, deleteProductFromMeta } from '@/lib/catalog-sync'
import Catalogue from '@/models/Catalogue'

export const dynamic = 'force-dynamic'

const MAX_IMAGE_SIZE = 5 * 1024 * 1024

const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

type RouteContext = {
  params: Promise<{ id: string }>
}

async function getUserContext() {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    return {
      error: 'Unauthorized',
      status: 401,
    }
  }

  const user: any = await User.findById(
    session.user.id,
  ).lean()

  if (!user) {
    return {
      error: 'User not found',
      status: 404,
    }
  }

  const tenantId = user.isTenant
    ? user.tenantId || user._id
    : user.parentTenantId || null

  return {
    user,
    tenantId,
  }
}

/** This user's product, whether userId was stored as an ObjectId or as text (older products). */
function getOwnerFilter(context: any, id: string) {
  return { _id: id, ...ownedByUser(String(context.user._id)) }
}

function parseFormData(formData: FormData) {
  const getString = (key: string) =>
    String(formData.get(key) ?? '').trim()

  const getNumber = (key: string) => {
    const value = Number(getString(key) || 0)

    if (!Number.isFinite(value)) {
      throw new Error(`Invalid ${key}.`)
    }

    return value
  }

  const getJSON = (key: string) => {
    try {
      return JSON.parse(getString(key) || '[]')
    } catch {
      throw new Error(`Invalid ${key} data.`)
    }
  }

  if (!getString('name')) {
    throw new Error('Product name is required.')
  }

  if (
    !mongoose.isValidObjectId(getString('categoryId'))
  ) {
    throw new Error('Select a valid category.')
  }

  if (
    !['INR', 'USD', 'EUR', 'GBP'].includes(
      getString('currency'),
    )
  ) {
    throw new Error('Invalid currency.')
  }

  if (
    !['ACTIVE', 'INACTIVE'].includes(
      getString('status'),
    )
  ) {
    throw new Error('Invalid status.')
  }

  const price = getNumber('price')
  const inventoryQuantity = getNumber(
    'inventoryQuantity',
  )

  if (price < 0) {
    throw new Error('Price cannot be negative.')
  }

  if (
    inventoryQuantity < 0 ||
    !Number.isInteger(inventoryQuantity)
  ) {
    throw new Error(
      'Stock quantity must be a non-negative whole number.',
    )
  }

  const tags = getJSON('tags')
  const options = getJSON('options')
  const variants = getJSON('variants')
  const specifications = getJSON('specifications')

  if (
    !Array.isArray(tags) ||
    !Array.isArray(options) ||
    !Array.isArray(variants) ||
    !Array.isArray(specifications)
  ) {
    throw new Error('Invalid product data.')
  }

  return {
    name: getString('name'),
    description: getString('description'),
    categoryId: getString('categoryId'),

    price,
    currency: getString('currency'),

    sku: getString('sku'),
    status: getString('status'),

    vendor: getString('vendor'),
    productType: getString('productType'),

    tags,

    inventoryQuantity,
    quantity: inventoryQuantity,

    trackInventory:
      getString('trackInventory') === 'true',

    weight: getNumber('weight'),
    weightUnit: getString('weightUnit') || 'kg',

    compareAtPrice: getNumber('compareAtPrice'),
    costPerItem: getNumber('costPerItem'),

    barcode: getString('barcode'),

    options,

    variants: variants.map((variant: any) => ({
      ...variant,
      quantity: Number(
        variant.inventoryQuantity ??
          variant.quantity ??
          0,
      ),
    })),

    specifications,

    seoTitle: getString('seoTitle'),
    seoDescription: getString('seoDescription'),
    handle: getString('handle'),
  }
}

async function uploadImage(file: File) {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error(
      'Only JPG, PNG, and WebP images are supported.',
    )
  }

  if (file.size > MAX_IMAGE_SIZE) {
    throw new Error(
      'Each image must be 5 MB or smaller.',
    )
  }

  const bytes = Buffer.from(await file.arrayBuffer())

  return {
    data: `data:${file.type};base64,${bytes.toString('base64')}`,
    alt: file.name,
    mimeType: file.type,
  }
}

export async function GET(
  _request: NextRequest,
  { params }: RouteContext,
) {
  try {
    await connectDB()

    const { id } = await params

    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid product ID.',
        },
        { status: 400 },
      )
    }

    const context: any = await getUserContext()

    if (context.error) {
      return NextResponse.json(
        {
          success: false,
          message: context.error,
        },
        { status: context.status },
      )
    }

    const product = await Product.findOne(
      getOwnerFilter(context, id),
    )
      .populate('categoryId', 'name')
      .lean()

    if (!product) {
      return NextResponse.json(
        {
          success: false,
          message: 'Product not found.',
        },
        { status: 404 },
      )
    }

    return NextResponse.json({
      success: true,
      product,
    })
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message:
          error.message || 'Unable to load product.',
      },
      { status: 500 },
    )
  }
}

export async function PUT(
  request: NextRequest,
  { params }: RouteContext,
) {
  try {
    await connectDB()

    const { id } = await params

    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid product ID.',
        },
        { status: 400 },
      )
    }

    const context: any = await getUserContext()

    if (context.error) {
      return NextResponse.json(
        {
          success: false,
          message: context.error,
        },
        { status: context.status },
      )
    }

    const filter = getOwnerFilter(context, id)

    const currentProduct: any =
      await Product.findOne(filter)

    if (!currentProduct) {
      return NextResponse.json(
        {
          success: false,
          message: 'Product not found.',
        },
        { status: 404 },
      )
    }

    const formData = await request.formData()

    const productData = parseFormData(formData)

    const images = (currentProduct.images || []).map(
      (image: any) =>
        image.toObject ? image.toObject() : image,
    )

    // Replace individual existing images.
    const replacementFiles: Record<number, File> = {}

    for (const [key, value] of formData.entries()) {
      if (
        key.startsWith('replaceImage_') &&
        value instanceof File &&
        value.size > 0
      ) {
        const index = Number(
          key.replace('replaceImage_', ''),
        )

        if (
          Number.isInteger(index) &&
          index >= 0
        ) {
          replacementFiles[index] = value
        }
      }
    }

    for (const [index, file] of Object.entries(
      replacementFiles,
    )) {
      const imageIndex = Number(index)

      if (imageIndex < images.length) {
        images[imageIndex] = await uploadImage(file)
      }
    }

    // Add new images without deleting existing images.
    const newFiles = formData
      .getAll('images')
      .filter(
        (item): item is File =>
          item instanceof File && item.size > 0,
      )

    for (const file of newFiles) {
      images.push(await uploadImage(file))
    }

    if (images.length > 10) {
      throw new Error(
        'A product can have a maximum of 10 images.',
      )
    }

    currentProduct.set({
      ...productData,
      images,
      imageUrl: images[0]?.data || '',
    })

    await currentProduct.save()

    // Keep WhatsApp in step: push the saved name/description/price/stock to
    // every synced Meta catalogue that contains this product.
    const metaSync = await pushProductsToMeta(
      String(currentProduct.userId),
      [String(currentProduct._id)],
    ).catch((error: any) => ({
      updated: 0,
      catalogues: 0,
      errors: [error?.message || 'Meta sync failed.'],
    }))

    return NextResponse.json({
      success: true,
      message: metaSync.errors.length
        ? `Product saved, but WhatsApp catalogue was not updated: ${metaSync.errors[0]}`
        : metaSync.updated
          ? 'Product updated and synced to WhatsApp.'
          : 'Product updated successfully.',
      product: currentProduct,
      metaSync,
    })
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message:
          error.message || 'Unable to update product.',
      },
      { status: 400 },
    )
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: RouteContext,
) {
  try {
    await connectDB()

    const { id } = await params

    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid product ID.',
        },
        { status: 400 },
      )
    }

    const context: any = await getUserContext()

    if (context.error) {
      return NextResponse.json(
        {
          success: false,
          message: context.error,
        },
        { status: context.status },
      )
    }

    const product: any = await Product.findOne(getOwnerFilter(context, id)).select('_id userId name metaRetailerId').lean()

    if (!product) {
      return NextResponse.json(
        {
          success: false,
          message: 'Product not found.',
        },
        { status: 404 },
      )
    }

    // 1. Remove it from Meta first. If Meta refuses, keep it here too so both stay the same.
    try {
      await deleteProductFromMeta(String(product.userId), String(product._id), String(product.metaRetailerId || product._id))
    } catch (metaError: any) {
      return NextResponse.json(
        {
          success: false,
          message: `Couldn't delete "${product.name}" on Meta, so it was not deleted here: ${metaError?.message || 'Meta error'}`,
        },
        { status: 502 },
      )
    }

    // 2. Meta confirmed: delete it here and take it out of every catalogue.
    const deletedProduct = await Product.findOneAndDelete(getOwnerFilter(context, id))
    await Catalogue.updateMany({ productIds: product._id }, { $pull: { productIds: product._id } })

    if (!deletedProduct) {
      return NextResponse.json(
        {
          success: false,
          message: 'Product not found.',
        },
        { status: 404 },
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Product deleted successfully.',
    })
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message:
          error.message || 'Unable to delete product.',
      },
      { status: 500 },
    )
  }
}