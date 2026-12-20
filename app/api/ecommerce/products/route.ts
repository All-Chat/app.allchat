
/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from 'next/server'
import { ownedByUser } from '@/lib/catalogue-owner'
import mongoose from 'mongoose'
import { getServerSession } from 'next-auth'

import { connectDB } from '@/lib/mongodb'
import { authOptions } from '@/lib/auth'
import { limitGuard, incrementUsage } from '@/lib/limits'

import User from '@/models/User'
import Product from '@/models/Product'
import Category from '@/models/Category'

// Register Category model before Product.populate()
void Category

export const dynamic = 'force-dynamic'

const MAX_IMAGE_SIZE = 5 * 1024 * 1024

const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

async function getUserContext() {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    return {
      error: 'Unauthorized',
      status: 401,
    }
  }

  const user: any = await User.findById(session.user.id).lean()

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

function parseJSON(
  value: FormDataEntryValue | null,
  fallback: any,
) {
  if (typeof value !== 'string' || !value.trim()) {
    return fallback
  }

  try {
    return JSON.parse(value)
  } catch {
    throw new Error('Invalid JSON form field.')
  }
}

async function readImages(formData: FormData) {
  const files = formData
    .getAll('images')
    .filter(
      (item): item is File =>
        item instanceof File && item.size > 0,
    )

  if (files.length > 10) {
    throw new Error(
      'A product can have a maximum of 10 images.',
    )
  }

  const images = []

  for (const file of files) {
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

    images.push({
      data: `data:${file.type};base64,${bytes.toString('base64')}`,
      alt: file.name,
      mimeType: file.type,
    })
  }

  return images
}

function getProductPayload(formData: FormData) {
  const numberValue = (key: string, fallback = 0) => {
    const rawValue = formData.get(key)

    if (rawValue === null || rawValue === '') {
      return fallback
    }

    const value = Number(rawValue)

    return Number.isFinite(value) ? value : fallback
  }

  const stringValue = (key: string) =>
    String(formData.get(key) ?? '').trim()

  const tags = parseJSON(formData.get('tags'), [])
  const options = parseJSON(formData.get('options'), [])
  const variants = parseJSON(formData.get('variants'), [])
  const specifications = parseJSON(
    formData.get('specifications'),
    [],
  )

  if (
    !Array.isArray(tags) ||
    !Array.isArray(options) ||
    !Array.isArray(variants) ||
    !Array.isArray(specifications)
  ) {
    throw new Error('Invalid product data.')
  }

  const name = stringValue('name')
  const categoryId = stringValue('categoryId')
  const currency = stringValue('currency')
  const status = stringValue('status')

  if (!name) {
    throw new Error('Product name is required.')
  }

  if (!mongoose.isValidObjectId(categoryId)) {
    throw new Error('Select a valid category.')
  }

  if (!['INR', 'USD', 'EUR', 'GBP'].includes(currency)) {
    throw new Error('Invalid currency.')
  }

  if (!['ACTIVE', 'INACTIVE'].includes(status)) {
    throw new Error('Invalid product status.')
  }

  const price = numberValue('price', -1)

  const inventoryQuantity = numberValue(
    'inventoryQuantity',
    -1,
  )

  if (price < 0 || inventoryQuantity < 0) {
    throw new Error('Invalid price or stock quantity.')
  }

  if (!Number.isInteger(inventoryQuantity)) {
    throw new Error(
      'Stock quantity must be a whole number.',
    )
  }

  return {
    name,
    description: stringValue('description'),
    categoryId,

    price,
    currency,

    sku: stringValue('sku'),
    status,

    vendor: stringValue('vendor'),
    productType: stringValue('productType'),

    tags: tags
      .map((tag: any) => String(tag).trim())
      .filter(Boolean),

    inventoryQuantity,
    quantity: inventoryQuantity,

    trackInventory:
      stringValue('trackInventory') === 'true',

    weight: numberValue('weight'),
    weightUnit: stringValue('weightUnit') || 'kg',

    compareAtPrice: numberValue('compareAtPrice'),
    costPerItem: numberValue('costPerItem'),

    barcode: stringValue('barcode'),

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

    seoTitle: stringValue('seoTitle'),
    seoDescription: stringValue('seoDescription'),
    handle: stringValue('handle'),
  }
}

/* GET PRODUCTS */

export async function GET() {
  try {
    await connectDB()

    const context: any = await getUserContext()

    if (context.error) {
      return NextResponse.json(
        {
          success: false,
          message: context.error,
        },
        {
          status: context.status,
        },
      )
    }

    // A user's own products, whether userId was stored as an ObjectId or as text (older products)
    const filter: any = ownedByUser(String(context.user._id))

    const products = await Product.find(filter)
      .populate('categoryId', 'name')
      .sort({ createdAt: -1 })
      .lean()

    return NextResponse.json({
      success: true,
      products,
    })
  } catch (error: any) {
    console.error('GET PRODUCTS ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message:
          error.message || 'Unable to load products.',
      },
      {
        status: 500,
      },
    )
  }
}

/* CREATE PRODUCT */

export async function POST(request: NextRequest) {
  try {
    await connectDB()

    const context: any = await getUserContext()

    if (context.error) {
      return NextResponse.json(
        {
          success: false,
          message: context.error,
        },
        {
          status: context.status,
        },
      )
    }

    const blocked = await limitGuard(String(context.user._id), 'products')
    if (blocked) return blocked

    const formData = await request.formData()

    const productData = getProductPayload(formData)

    const images = await readImages(formData)

    // Confirm that the selected category exists.
    const categoryExists = await Category.exists({
      _id: productData.categoryId,
    })

    if (!categoryExists) {
      return NextResponse.json(
        {
          success: false,
          message: 'Selected category does not exist.',
        },
        {
          status: 400,
        },
      )
    }

    const product = await Product.create({
      ...productData,

      images,
      imageUrl: images[0]?.data || '',

      userId: context.user._id,
      tenantId: context.tenantId,
    })

    await incrementUsage(String(context.user._id), 'products')

    return NextResponse.json(
      {
        success: true,
        message: 'Product created successfully.',
        product,
      },
      {
        status: 201,
      },
    )
  } catch (error: any) {
    console.error('CREATE PRODUCT ERROR:', error)

    return NextResponse.json(
      {
        success: false,
        message:
          error.message || 'Unable to create product.',
      },
      {
        status: 400,
      },
    )
  }
}
