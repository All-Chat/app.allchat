
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @next/next/no-img-element, react-hooks/set-state-in-effect */
'use client'

import {
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import { useRouter } from 'next/navigation'
import Sidebar from '@/components/Sidebar'
import {
  ArrowLeft,
  ImagePlus,
  Package,
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  Plus,
  Trash2,
  Layers,
  Search,
  Truck,
  WandSparkles,
  Tag,
  Settings2,
  RefreshCw,
  Boxes,
} from 'lucide-react'

type Category = {
  _id: string
  name: string
  status: string
}

type ProductImage = {
  url: string
  alt?: string
}

type ProductOption = {
  name: string
  values: string
}

type ProductVariant = {
  title: string
  sku: string
  price: string
  compareAtPrice: string
  costPerItem: string
  inventoryQuantity: string
  barcode: string
  optionValues: Record<string, string>
}

type Specification = {
  name: string
  value: string
}

type ProductForm = {
  name: string
  description: string
  categoryId: string
  price: string
  currency: string
  sku: string
  status: 'ACTIVE' | 'INACTIVE'
  vendor: string
  productType: string
  tags: string
  inventoryQuantity: string
  trackInventory: boolean
  weight: string
  weightUnit: string
  compareAtPrice: string
  costPerItem: string
  barcode: string
  seoTitle: string
  seoDescription: string
  handle: string
}

const initialForm: ProductForm = {
  name: '',
  description: '',
  categoryId: '',
  price: '',
  currency: 'INR',
  sku: '',
  status: 'ACTIVE',
  vendor: '',
  productType: '',
  tags: '',
  inventoryQuantity: '0',
  trackInventory: true,
  weight: '',
  weightUnit: 'kg',
  compareAtPrice: '',
  costPerItem: '',
  barcode: '',
  seoTitle: '',
  seoDescription: '',
  handle: '',
}

const newOption = (): ProductOption => ({
  name: '',
  values: '',
})

const newSpecification = (): Specification => ({
  name: '',
  value: '',
})

function newVariant(
  price = '',
  optionValues: Record<string, string> = {},
): ProductVariant {
  return {
    title: Object.values(optionValues).filter(Boolean).join(' / '),
    sku: '',
    price,
    compareAtPrice: '',
    costPerItem: '',
    inventoryQuantity: '0',
    barcode: '',
    optionValues,
  }
}

function asString(value: unknown, fallback = ''): string {
  return value === undefined || value === null
    ? fallback
    : String(value)
}

function optionValues(option: ProductOption): string[] {
  return [
    ...new Set(
      option.values
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ]
}

function makeCombinations(
  options: ProductOption[],
): Record<string, string>[] {
  const validOptions = options
    .filter(
      (option) =>
        option.name.trim() &&
        optionValues(option).length > 0,
    )
    .map((option) => ({
      name: option.name.trim(),
      values: optionValues(option),
    }))

  if (!validOptions.length) return []

  return validOptions.reduce<Record<string, string>[]>(
    (current, option) =>
      current.flatMap((combination) =>
        option.values.map((value) => ({
          ...combination,
          [option.name]: value,
        })),
      ),
    [{}],
  )
}

function combinationKey(
  values: Record<string, string>,
): string {
  return Object.entries(values)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${name}:${value}`)
    .join('|')
}

function readOptions(value: unknown): ProductOption[] {
  if (!Array.isArray(value)) return []

  return value.map((item: any) => ({
    name: String(item?.name ?? ''),
    values: Array.isArray(item?.values)
      ? item.values.join(', ')
      : String(item?.values ?? ''),
  }))
}

function readVariants(value: unknown): ProductVariant[] {
  if (!Array.isArray(value)) return []

  return value.map((item: any) => {
    const raw = item?.options

    const optionValues: Record<string, string> =
      raw &&
      typeof raw === 'object' &&
      !Array.isArray(raw)
        ? Object.fromEntries(
            Object.entries(raw).map(([key, val]) => [
              key,
              String(val ?? ''),
            ]),
          )
        : {}

    return {
      title: String(item?.title ?? ''),
      sku: String(item?.sku ?? ''),
      price: asString(item?.price),
      compareAtPrice: asString(item?.compareAtPrice),
      costPerItem: asString(item?.costPerItem),
      inventoryQuantity: asString(
        item?.inventoryQuantity ?? item?.quantity,
        '0',
      ),
      barcode: String(item?.barcode ?? ''),
      optionValues,
    }
  })
}

function readSpecifications(value: unknown): Specification[] {
  if (Array.isArray(value)) {
    return value
      .filter(
        (item) =>
          item && typeof item === 'object',
      )
      .map((item: any) => ({
        name: String(item.name ?? ''),
        value: String(item.value ?? ''),
      }))
  }

  if (value && typeof value === 'object') {
    return Object.entries(value).map(([name, val]) => ({
      name,
      value: String(val ?? ''),
    }))
  }

  return []
}

/*
 * Category API response normalizer.
 *
 * Supports:
 * { success: true, categories: [...] }
 * { categories: [...] }
 * { data: [...] }
 * { data: { categories: [...] } }
 * [...]
 */
function normalizeCategories(response: any): Category[] {
  const possibleLists = [
    response?.categories,
    response?.data?.categories,
    response?.data,
    response?.results,
    response,
  ]

  const list = possibleLists.find(Array.isArray)

  if (!Array.isArray(list)) return []

  return list
    .map((item: any) => {
      const id =
        item?._id ||
        item?.id ||
        item?.categoryId

      const name =
        item?.name ||
        item?.categoryName ||
        item?.title

      if (!id || !name) return null

      return {
        _id: String(id),
        name: String(name),
        status: String(
          item?.status || item?.isActive === false
            ? item?.status || 'INACTIVE'
            : item?.status || 'ACTIVE',
        ).toUpperCase(),
      } as Category
    })
    .filter(Boolean) as Category[]
}

const inputClass =
  'mt-2.5 block w-full min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-emerald-300 focus:border-[#0CCB66] focus:ring-4 focus:ring-[#0CCB66]/10'

const labelClass =
  'block text-sm font-semibold text-slate-800'

const sectionClass =
  'mb-7 overflow-hidden rounded-2xl border border-emerald-100/80 bg-white shadow-[0_4px_24px_rgba(15,23,42,0.035)]'

const sectionHeaderClass =
  'flex flex-col gap-4 border-b border-emerald-50 bg-gradient-to-r from-emerald-50/70 via-white to-white px-5 py-5 sm:px-7 sm:py-6 lg:flex-row lg:items-center lg:justify-between'

const sectionBodyClass =
  'space-y-7 p-5 sm:p-7'

const secondaryButtonClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-[#0CCB66] hover:bg-emerald-50 hover:text-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-100'

const primaryButtonClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#0CCB66] bg-[#0CCB66] px-5 py-3 text-sm font-bold text-white shadow-sm shadow-emerald-200 transition hover:border-[#08b85b] hover:bg-[#08b85b] focus:outline-none focus:ring-4 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:opacity-50'

function SectionTitle({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode
  title: string
  description: string
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50 text-emerald-700">
        {icon}
      </div>

      <div className="min-w-0">
        <h2 className="text-lg font-bold text-slate-950">
          {title}
        </h2>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-600">
          {description}
        </p>
      </div>
    </div>
  )
}

export default function AddProductPage() {
  const router = useRouter()

  const [productId, setProductId] = useState('')
  const [categories, setCategories] = useState<Category[]>([])
  const [categoriesLoading, setCategoriesLoading] = useState(true)
  const [categoryError, setCategoryError] = useState('')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [form, setForm] = useState<ProductForm>(initialForm)
  const [options, setOptions] = useState<ProductOption[]>([])
  const [variants, setVariants] = useState<ProductVariant[]>([])
  const [specifications, setSpecifications] = useState<Specification[]>([])

  const [existingImages, setExistingImages] = useState<ProductImage[]>([])
  const [newImages, setNewImages] = useState<File[]>([])
  const [newImagePreviews, setNewImagePreviews] = useState<ProductImage[]>([])
  const [replacementFiles, setReplacementFiles] = useState<Record<number, File>>({})
  const [replacingImageIndex, setReplacingImageIndex] = useState<number | null>(null)

  const isEditing = Boolean(productId)

  const visibleImages = useMemo(
    () => [...existingImages, ...newImagePreviews],
    [existingImages, newImagePreviews],
  )

  const combinations = useMemo(
    () => makeCombinations(options),
    [options],
  )

  const activeCategories = categories.filter(
    (category) =>
      category.status !== 'INACTIVE' ||
      category._id === form.categoryId,
  )

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setProductId(params.get('id') || '')
  }, [])

  // Load categories independently so the dropdown can display
  // categories even if product details fail to load.
  useEffect(() => {
    let cancelled = false

    async function loadCategories() {
      setCategoriesLoading(true)
      setCategoryError('')

      try {
        const response = await fetch(
          '/api/ecommerce/categories',
          {
            method: 'GET',
            cache: 'no-store',
            headers: {
              Accept: 'application/json',
            },
          },
        )

        const data = await response.json()

        if (!response.ok || data?.success === false) {
          throw new Error(
            data?.message ||
            data?.error ||
            'Could not load categories.',
          )
        }

        const list = normalizeCategories(data)

        if (!cancelled) {
          setCategories(list)

          if (list.length === 0) {
            setCategoryError(
              'No categories were returned by the category API.',
            )
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Category loading error:', err)

          setCategories([])
          setCategoryError(
            err instanceof Error
              ? err.message
              : 'Could not load categories.',
          )
        }
      } finally {
        if (!cancelled) {
          setCategoriesLoading(false)
        }
      }
    }

    void loadCategories()

    return () => {
      cancelled = true
    }
  }, [])

  // Load product details when editing an existing product.
  useEffect(() => {
    let cancelled = false

    async function loadProduct() {
      if (!productId) {
        setForm(initialForm)
        setOptions([])
        setVariants([])
        setSpecifications([])
        setExistingImages([])
        setNewImages([])
        setNewImagePreviews([])
        setLoading(false)
        return
      }

      setLoading(true)
      setError('')

      try {
        const response = await fetch(
          `/api/ecommerce/products/${encodeURIComponent(productId)}`,
          { cache: 'no-store' },
        )

        const data = await response.json()

        if (!response.ok || !data.success || !data.product) {
          throw new Error(
            data.message || 'Could not load the product.',
          )
        }

        const product = data.product

        const categoryId =
          typeof product.categoryId === 'string'
            ? product.categoryId
            : product.categoryId?._id || ''

        let images: ProductImage[] = Array.isArray(product.images)
          ? product.images
              .map((image: any, index: number) => ({
                url:
                  typeof image?.url === 'string' &&
                  image.url.trim()
                    ? image.url
                    : `/api/ecommerce/products/${encodeURIComponent(productId)}/image?index=${index}`,
                alt:
                  image?.alt ||
                  `Product image ${index + 1}`,
              }))
              .filter((image: ProductImage) => Boolean(image.url))
          : []

        if (!images.length && product.imageUrl) {
          images = [
            {
              url: product.imageUrl,
              alt: product.name || 'Product image',
            },
          ]
        }

        if (!images.length && product._id) {
          images = [
            {
              url: `/api/ecommerce/products/${encodeURIComponent(productId)}/image?index=0`,
              alt: product.name || 'Product image',
            },
          ]
        }

        if (cancelled) return

        setForm({
          ...initialForm,
          name: product.name || '',
          description: product.description || '',
          categoryId,
          price: asString(product.price),
          currency: product.currency || 'INR',
          sku: product.sku || '',
          status:
            String(product.status).toUpperCase() === 'INACTIVE'
              ? 'INACTIVE'
              : 'ACTIVE',
          vendor: product.vendor || '',
          productType: product.productType || '',
          tags: Array.isArray(product.tags)
            ? product.tags.join(', ')
            : '',
          inventoryQuantity: asString(
            product.inventoryQuantity ?? product.quantity,
            '0',
          ),
          trackInventory: product.trackInventory ?? true,
          weight: asString(product.weight),
          weightUnit: product.weightUnit || 'kg',
          compareAtPrice: asString(product.compareAtPrice),
          costPerItem: asString(product.costPerItem),
          barcode: product.barcode || '',
          seoTitle: product.seoTitle || '',
          seoDescription:
            product.seoDescription ||
            product.metaDescription ||
            '',
          handle: product.handle || '',
        })

        setExistingImages(images)
        setOptions(readOptions(product.options))
        setVariants(readVariants(product.variants))
        setSpecifications(readSpecifications(product.specifications))
        setNewImages([])
        setNewImagePreviews([])
        setReplacementFiles({})
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not load product details.',
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadProduct()

    return () => {
      cancelled = true
    }
  }, [productId])

  function setField<K extends keyof ProductForm>(
    field: K,
    value: ProductForm[K],
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }))
  }

  function updateOption(
    index: number,
    field: keyof ProductOption,
    value: string,
  ) {
    setOptions((previous) =>
      previous.map((option, i) =>
        i === index
          ? { ...option, [field]: value }
          : option,
      ),
    )
  }

  function updateVariant(
    index: number,
    field: keyof Omit<ProductVariant, 'optionValues'>,
    value: string,
  ) {
    setVariants((previous) =>
      previous.map((variant, i) =>
        i === index
          ? { ...variant, [field]: value }
          : variant,
      ),
    )
  }

  function updateSpecification(
    index: number,
    field: keyof Specification,
    value: string,
  ) {
    setSpecifications((previous) =>
      previous.map((item, i) =>
        i === index
          ? { ...item, [field]: value }
          : item,
      ),
    )
  }

  function generateVariants() {
    if (!combinations.length) {
      setError(
        'Add an option name and at least one value before generating variants.',
      )
      return
    }

    if (combinations.length > 200) {
      setError(
        'This creates more than 200 variants. Please reduce the option values.',
      )
      return
    }

    const existing = new Map(
      variants.map((variant) => [
        combinationKey(variant.optionValues),
        variant,
      ]),
    )

    setVariants(
      combinations.map((values) => {
        const previous = existing.get(combinationKey(values))
        const title = Object.values(values).join(' / ')

        return previous
          ? { ...previous, title, optionValues: values }
          : newVariant(form.price, values)
      }),
    )

    setError('')
    setSuccess('')
  }

  function selectImages(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || [])
    event.target.value = ''

    if (!files.length) return

    const totalImages =
      existingImages.length + newImages.length

    if (totalImages + files.length > 10) {
      setError('A product can have a maximum of 10 images.')
      return
    }

    for (const file of files) {
      if (
        ![
          'image/jpeg',
          'image/png',
          'image/webp',
        ].includes(file.type)
      ) {
        setError('Only JPG, PNG, and WebP images are supported.')
        return
      }

      if (file.size > 5 * 1024 * 1024) {
        setError('Each image must be 5 MB or smaller.')
        return
      }
    }

    setError('')
    setSuccess('')

    setNewImages((previous) => [
      ...previous,
      ...files,
    ])

    setNewImagePreviews((previous) => [
      ...previous,
      ...files.map((file) => ({
        url: URL.createObjectURL(file),
        alt: file.name,
      })),
    ])
  }

  function replaceImageAt(index: number) {
    setReplacingImageIndex(index)

    document
      .getElementById('replace-product-image')
      ?.click()
  }

  function handleReplaceImage(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0]
    const index = replacingImageIndex

    event.target.value = ''

    if (!file || index === null) return

    if (
      ![
        'image/jpeg',
        'image/png',
        'image/webp',
      ].includes(file.type)
    ) {
      setError('Only JPG, PNG, and WebP images are supported.')
      setReplacingImageIndex(null)
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Each image must be 5 MB or smaller.')
      setReplacingImageIndex(null)
      return
    }

    setError('')
    setSuccess('')

    const previewUrl = URL.createObjectURL(file)

    if (index < existingImages.length) {
      setExistingImages((previous) =>
        previous.map((image, i) =>
          i === index
            ? { ...image, url: previewUrl, alt: file.name }
            : image,
        ),
      )

      setReplacementFiles((previous) => ({
        ...previous,
        [index]: file,
      }))
    } else {
      const newIndex = index - existingImages.length

      setNewImages((previous) =>
        previous.map((image, i) =>
          i === newIndex ? file : image,
        ),
      )

      setNewImagePreviews((previous) =>
        previous.map((image, i) => {
          if (i !== newIndex) return image

          if (image.url.startsWith('blob:')) {
            URL.revokeObjectURL(image.url)
          }

          return {
            url: previewUrl,
            alt: file.name,
          }
        }),
      )
    }

    setReplacingImageIndex(null)
  }

  function removeSelectedImage(index: number) {
    if (index < existingImages.length) {
      return
    }

    const newIndex = index - existingImages.length
    const preview = newImagePreviews[newIndex]

    if (preview?.url.startsWith('blob:')) {
      URL.revokeObjectURL(preview.url)
    }

    setNewImages((previous) =>
      previous.filter((_, i) => i !== newIndex),
    )

    setNewImagePreviews((previous) =>
      previous.filter((_, i) => i !== newIndex),
    )
  }

  function cancelImageReplacement() {
    newImagePreviews.forEach((image) => {
      if (image.url.startsWith('blob:')) {
        URL.revokeObjectURL(image.url)
      }
    })

    setNewImages([])
    setNewImagePreviews([])

    Object.keys(replacementFiles).forEach((key) => {
      const index = Number(key)
      const original = existingImages[index]

      if (original) {
        // The original URL is restored by reloading the product.
      }
    })

    setReplacementFiles({})
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setError('')
    setSuccess('')

    if (!form.name.trim()) {
      return setError('Enter a product name.')
    }

    if (!form.categoryId) {
      return setError('Select a product category.')
    }

    const selectedCategory = categories.find(
      (category) => category._id === form.categoryId,
    )

    if (!selectedCategory) {
      return setError(
        'The selected category could not be found. Please refresh the categories.',
      )
    }

    const price = Number(form.price)
    const quantity = Number(form.inventoryQuantity)

    const compareAtPrice = form.compareAtPrice.trim()
      ? Number(form.compareAtPrice)
      : 0

    const costPerItem = form.costPerItem.trim()
      ? Number(form.costPerItem)
      : 0

    const weight = form.weight.trim()
      ? Number(form.weight)
      : 0

    if (
      form.price.trim() === '' ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      return setError('Enter a valid selling price.')
    }

    if (
      !['INR', 'USD', 'EUR', 'GBP'].includes(form.currency)
    ) {
      return setError('Select a supported currency.')
    }

    if (!Number.isInteger(quantity) || quantity < 0) {
      return setError(
        'Stock quantity must be a whole number of zero or more.',
      )
    }

    if (
      !Number.isFinite(compareAtPrice) ||
      compareAtPrice < 0 ||
      !Number.isFinite(costPerItem) ||
      costPerItem < 0
    ) {
      return setError(
        'Enter valid comparison and cost prices.',
      )
    }

    if (!Number.isFinite(weight) || weight < 0) {
      return setError('Enter a valid product weight.')
    }

    const cleanOptions = options
      .filter(
        (option) =>
          option.name.trim() &&
          optionValues(option).length,
      )
      .map((option) => ({
        name: option.name.trim(),
        values: optionValues(option),
      }))

    const cleanVariants = variants.map((variant) => ({
      title:
        variant.title.trim() ||
        Object.values(variant.optionValues)
          .filter(Boolean)
          .join(' / ') ||
        'Default',
      sku: variant.sku.trim(),
      price: Number(variant.price),
      compareAtPrice: variant.compareAtPrice.trim()
        ? Number(variant.compareAtPrice)
        : 0,
      costPerItem: variant.costPerItem.trim()
        ? Number(variant.costPerItem)
        : 0,
      inventoryQuantity: Number(variant.inventoryQuantity),
      quantity: Number(variant.inventoryQuantity),
      barcode: variant.barcode.trim(),
      options: variant.optionValues,
    }))

    for (const variant of cleanVariants) {
      if (
        !Number.isFinite(variant.price) ||
        variant.price < 0
      ) {
        return setError(
          `Enter a valid price for "${variant.title}".`,
        )
      }

      if (
        !Number.isFinite(variant.compareAtPrice) ||
        variant.compareAtPrice < 0 ||
        !Number.isFinite(variant.costPerItem) ||
        variant.costPerItem < 0
      ) {
        return setError(
          `Enter valid optional prices for "${variant.title}".`,
        )
      }

      if (
        !Number.isInteger(variant.inventoryQuantity) ||
        variant.inventoryQuantity < 0
      ) {
        return setError(
          `Enter a whole-number stock quantity for "${variant.title}".`,
        )
      }
    }

    const cleanSpecifications = specifications
      .filter(
        (item) =>
          item.name.trim() &&
          item.value.trim(),
      )
      .map((item) => ({
        name: item.name.trim(),
        value: item.value.trim(),
      }))

    setSaving(true)

    try {
      const body = new FormData()

      body.append('name', form.name.trim())
      body.append('description', form.description.trim())
      body.append('categoryId', form.categoryId)
      body.append('price', String(price))
      body.append('currency', form.currency)
      body.append('sku', form.sku.trim())
      body.append('status', form.status)
      body.append('vendor', form.vendor.trim())
      body.append('productType', form.productType.trim())

      body.append(
        'tags',
        JSON.stringify(
          form.tags
            .split(',')
            .map((tag) => tag.trim())
            .filter(Boolean),
        ),
      )

      body.append('inventoryQuantity', String(quantity))
      body.append('trackInventory', String(form.trackInventory))
      body.append('weight', String(weight))
      body.append('weightUnit', form.weightUnit)
      body.append('compareAtPrice', String(compareAtPrice))
      body.append('costPerItem', String(costPerItem))
      body.append('barcode', form.barcode.trim())

      body.append('options', JSON.stringify(cleanOptions))
      body.append('variants', JSON.stringify(cleanVariants))
      body.append(
        'specifications',
        JSON.stringify(cleanSpecifications),
      )

      body.append('seoTitle', form.seoTitle.trim())
      body.append('seoDescription', form.seoDescription.trim())
      body.append('handle', form.handle.trim())

      newImages.forEach((file) => {
        body.append('images', file)
      })

      Object.entries(replacementFiles).forEach(
        ([index, file]) => {
          body.append(`replaceImage_${index}`, file)
        },
      )

      const response = await fetch(
        isEditing
          ? `/api/ecommerce/products/${encodeURIComponent(productId)}`
          : '/api/ecommerce/products',
        {
          method: isEditing ? 'PUT' : 'POST',
          body,
        },
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
          `Unable to ${isEditing ? 'update' : 'create'} product.`,
        )
      }

      // Saved, but the WhatsApp catalogue could not be updated: keep the
      // message on screen so the reason (e.g. expired Meta token) is seen.
      if (result.metaSync?.errors?.length) {
        setError(result.message)
        return
      }

      setSuccess(
        isEditing
          ? result.message || 'Product updated successfully.'
          : 'Product created successfully.',
      )

      window.setTimeout(() => {
        router.push('/ecommerce/products/list')
        router.refresh()
      }, 700)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#effff5] via-[#f8fffb] to-slate-50">
      <Sidebar />

      <main className="min-h-screen min-w-0 px-3 py-5 sm:px-6 sm:py-8 md:ml-64 lg:px-8">
        <div className="mx-auto w-full max-w-6xl">

          {/* Page heading */}
          <header className="relative mb-7 overflow-hidden rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-7">
            <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full bg-[#0CCB66]/[0.07] blur-2xl" />
            <div className="pointer-events-none absolute -bottom-24 right-44 h-48 w-48 rounded-full bg-emerald-100/60 blur-2xl" />

            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={() => router.push('/ecommerce/products/list')}
                  aria-label="Back to products"
                  className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                >
                  <ArrowLeft size={19} />
                </button>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0CCB66]/10 text-[#08a951]">
                      <Package size={23} />
                    </span>

                    <h1 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                      {isEditing ? 'Edit product' : 'Add product'}
                    </h1>
                  </div>

                  <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
                    Manage product details, images, inventory, variations,
                    pricing, and search engine information.
                  </p>
                </div>
              </div>

              <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-emerald-800">
                <span className="h-2.5 w-2.5 rounded-full bg-[#0CCB66]" />
                Product management
              </span>
            </div>
          </header>

          {/* Category loading error */}
          {categoryError && (
            <div className="mb-5 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <AlertCircle className="mt-0.5 shrink-0 text-amber-700" size={19} />
                <div>
                  <p className="text-sm font-bold text-amber-900">
                    Category loading issue
                  </p>
                  <p className="mt-1 text-xs leading-5 text-amber-800">
                    {categoryError}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  setCategoriesLoading(true)
                  setCategoryError('')

                  try {
                    const response = await fetch(
                      '/api/ecommerce/categories',
                      { cache: 'no-store' },
                    )
                    const data = await response.json()

                    if (!response.ok || data?.success === false) {
                      throw new Error(
                        data?.message || 'Could not load categories.',
                      )
                    }

                    const list = normalizeCategories(data)
                    setCategories(list)

                    if (!list.length) {
                      setCategoryError('No categories found in the API response.')
                    }
                  } catch (err) {
                    setCategoryError(
                      err instanceof Error
                        ? err.message
                        : 'Could not load categories.',
                    )
                  } finally {
                    setCategoriesLoading(false)
                  }
                }}
                className={secondaryButtonClass}
              >
                <RefreshCw size={15} />
                Retry
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium leading-6 text-red-900"
            >
              <AlertCircle size={20} className="mt-0.5 shrink-0" />
              <p className="min-w-0 flex-1 break-words">{error}</p>

              <button
                type="button"
                onClick={() => setError('')}
                aria-label="Dismiss error"
                className="rounded-lg border border-red-200 p-1.5 hover:bg-red-100"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {success && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
              <CheckCircle2 size={20} className="shrink-0" />
              <p>{success}</p>
            </div>
          )}

          {loading ? (
            <div className="flex min-h-72 items-center justify-center gap-3 rounded-2xl border border-emerald-100 bg-white text-sm font-semibold text-slate-600 shadow-sm">
              <Loader2 size={22} className="animate-spin text-[#0CCB66]" />
              Loading product information...
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="min-w-0">

              {/* Product information */}
              <section className={sectionClass}>
                <div className={sectionHeaderClass}>
                  <SectionTitle
                    icon={<Package size={21} />}
                    title="Product information"
                    description="Enter the basic details of your product."
                  />
                </div>

                <div className={sectionBodyClass}>
                  <div className="grid grid-cols-1 gap-x-6 gap-y-6 md:grid-cols-2">

                    <div className="min-w-0 md:col-span-2">
                      <label className={labelClass}>
                        Product name <span className="text-red-500">*</span>
                      </label>

                      <input
                        required
                        maxLength={150}
                        value={form.name}
                        onChange={(e) => setField('name', e.target.value)}
                        placeholder="e.g. Premium water bottle"
                        className={inputClass}
                      />
                    </div>

                    <div className="min-w-0 md:col-span-2">
                      <label className={labelClass}>
                        Description
                      </label>

                      <textarea
                        rows={4}
                        maxLength={3000}
                        value={form.description}
                        onChange={(e) => setField('description', e.target.value)}
                        placeholder="Describe your product and its benefits..."
                        className={`${inputClass} resize-y`}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Category <span className="text-red-500">*</span>
                      </label>

                      <select
                        required
                        value={form.categoryId}
                        onChange={(e) => setField('categoryId', e.target.value)}
                        disabled={categoriesLoading}
                        className={`${inputClass} disabled:cursor-wait disabled:bg-slate-50`}
                      >
                        <option value="">
                          {categoriesLoading
                            ? 'Loading categories...'
                            : categories.length
                              ? 'Select category'
                              : 'No categories available'}
                        </option>

                        {activeCategories.map((category) => (
                          <option
                            key={category._id}
                            value={category._id}
                          >
                            {category.name}
                            {category.status === 'INACTIVE'
                              ? ' (Inactive)'
                              : ''}
                          </option>
                        ))}
                      </select>

                      {!categoriesLoading && categories.length > 0 && (
                        <p className="mt-2 text-xs text-emerald-700">
                          {categories.length} categor{categories.length === 1 ? 'y' : 'ies'} available
                        </p>
                      )}
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Product SKU
                      </label>

                      <input
                        value={form.sku}
                        onChange={(e) => setField('sku', e.target.value)}
                        placeholder="e.g. PRODUCT-001"
                        className={inputClass}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Vendor / brand
                      </label>

                      <input
                        value={form.vendor}
                        onChange={(e) => setField('vendor', e.target.value)}
                        placeholder="Brand or supplier"
                        className={inputClass}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Product type
                      </label>

                      <input
                        value={form.productType}
                        onChange={(e) => setField('productType', e.target.value)}
                        placeholder="e.g. Home & kitchen"
                        className={inputClass}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Barcode
                      </label>

                      <input
                        value={form.barcode}
                        onChange={(e) => setField('barcode', e.target.value)}
                        placeholder="UPC or EAN"
                        className={inputClass}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        URL handle
                      </label>

                      <input
                        value={form.handle}
                        onChange={(e) => setField('handle', e.target.value)}
                        placeholder="premium-water-bottle"
                        className={inputClass}
                      />
                    </div>

                    <div className="min-w-0 md:col-span-2">
                      <label className={labelClass}>
                        Tags
                      </label>

                      <input
                        value={form.tags}
                        onChange={(e) => setField('tags', e.target.value)}
                        placeholder="bottle, reusable, kitchen"
                        className={inputClass}
                      />

                      <p className="mt-2 text-xs leading-5 text-slate-500">
                        Separate tags with commas.
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Pricing and inventory */}
              <section className={sectionClass}>
                <div className={sectionHeaderClass}>
                  <SectionTitle
                    icon={<Tag size={21} />}
                    title="Pricing & inventory"
                    description="Set default product pricing and stock. Individual variants can have different prices and quantities."
                  />
                </div>

                <div className={sectionBodyClass}>
                  <div className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2">

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Default selling price <span className="text-red-500">*</span>
                      </label>

                      <div className="mt-2.5 grid grid-cols-[minmax(105px,0.7fr)_minmax(0,1.3fr)] gap-3">
                        <select
                          aria-label="Currency"
                          value={form.currency}
                          onChange={(e) => setField('currency', e.target.value)}
                          className="block w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#0CCB66] focus:ring-4 focus:ring-emerald-100"
                        >
                          <option value="INR">INR ₹</option>
                          <option value="USD">USD $</option>
                          <option value="EUR">EUR €</option>
                          <option value="GBP">GBP £</option>
                        </select>

                        <input
                          required
                          type="number"
                          min="0"
                          step="0.01"
                          value={form.price}
                          onChange={(e) => setField('price', e.target.value)}
                          placeholder="Selling price"
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Compare-at price
                      </label>

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.compareAtPrice}
                        onChange={(e) => setField('compareAtPrice', e.target.value)}
                        placeholder="Original price (optional)"
                        className={inputClass}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Cost per item
                      </label>

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.costPerItem}
                        onChange={(e) => setField('costPerItem', e.target.value)}
                        placeholder="Your purchase cost"
                        className={inputClass}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Product status
                      </label>

                      <select
                        value={form.status}
                        onChange={(e) =>
                          setField(
                            'status',
                            e.target.value as ProductForm['status'],
                          )
                        }
                        className={inputClass}
                      >
                        <option value="ACTIVE">Active</option>
                        <option value="INACTIVE">Inactive</option>
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Default stock quantity
                      </label>

                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={form.inventoryQuantity}
                        onChange={(e) =>
                          setField('inventoryQuantity', e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="mt-2.5 flex h-[calc(100%-0.625rem)] min-h-20 cursor-pointer items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-4 transition hover:border-emerald-300 hover:bg-emerald-50">
                        <input
                          type="checkbox"
                          checked={form.trackInventory}
                          onChange={(e) =>
                            setField('trackInventory', e.target.checked)
                          }
                          className="mt-1 h-4 w-4 shrink-0 accent-[#0CCB66]"
                        />

                        <span>
                          <span className="block text-sm font-bold text-slate-900">
                            Track inventory
                          </span>

                          <span className="mt-1 block text-xs leading-5 text-slate-600">
                            Keep track of stock for this product.
                          </span>
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              </section>

              {/* Product images */}
              <section className={sectionClass}>
                <div className={sectionHeaderClass}>
                  <SectionTitle
                    icon={<ImagePlus size={21} />}
                    title="Product images"
                    description="Upload up to 10 JPG, PNG, or WebP images. Each image must be 5 MB or smaller."
                  />
                </div>

                <div className={sectionBodyClass}>

                  {newImages.length > 0 && (
                    <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm leading-6 text-emerald-950">
                        {newImages.length} new image{newImages.length === 1 ? '' : 's'} selected. They will be added when you save.
                      </p>

                      <button
                        type="button"
                        onClick={cancelImageReplacement}
                        className={secondaryButtonClass}
                      >
                        Cancel new images
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">

                    <input
                      id="replace-product-image"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={handleReplaceImage}
                    />

                    {visibleImages.map((image, index) => (
                      <div
                        key={`${image.url}-${index}`}
                        className="min-w-0 rounded-xl border border-emerald-100 bg-white p-3 shadow-sm"
                      >
                        <div className="flex h-36 items-center justify-center overflow-hidden rounded-lg border border-slate-100 bg-slate-50 p-2 sm:h-44">
                          <img
                            src={image.url}
                            alt={image.alt || `Product image ${index + 1}`}
                            className="h-full w-full object-contain"
                            onError={(event) => {
                              console.error(
                                'Product image failed to load:',
                                image.url,
                              )
                              event.currentTarget.style.display = 'none'
                            }}
                          />
                        </div>

                        <div className="mt-3 flex min-w-0 items-center justify-between gap-2">
                          <span className="truncate text-xs font-bold text-slate-700">
                            {index === 0 ? 'Main image' : `Image ${index + 1}`}
                          </span>

                          {replacementFiles[index] && (
                            <span className="text-xs font-semibold text-emerald-700">
                              Changed
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => replaceImageAt(index)}
                          className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                        >
                          <ImagePlus size={15} />
                          Replace image
                        </button>

                        {index >= existingImages.length && (
                          <button
                            type="button"
                            onClick={() => removeSelectedImage(index)}
                            className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 size={15} />
                            Remove image
                          </button>
                        )}
                      </div>
                    ))}

                    {visibleImages.length < 10 && (
                      <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 p-5 text-center transition hover:border-[#0CCB66] hover:bg-emerald-50">
                        <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-100 bg-white text-emerald-700">
                          <ImagePlus size={23} />
                        </span>

                        <span className="mt-4 text-sm font-bold text-slate-900">
                          Add images
                        </span>

                        <span className="mt-2 text-xs leading-5 text-slate-600">
                          Choose image files
                        </span>

                        <input
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp"
                          onChange={selectImages}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>

                  <p className="text-xs leading-5 text-slate-500">
                    Existing images remain unchanged unless you replace them. New images are added to the product.
                  </p>
                </div>
              </section>

              {/* Shipping */}
              <section className={sectionClass}>
                <div className={sectionHeaderClass}>
                  <SectionTitle
                    icon={<Truck size={21} />}
                    title="Shipping & weight"
                    description="Optional details for physical products."
                  />
                </div>

                <div className={sectionBodyClass}>
                  <div className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2">

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Weight
                      </label>

                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={form.weight}
                        onChange={(e) => setField('weight', e.target.value)}
                        placeholder="Enter weight"
                        className={inputClass}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className={labelClass}>
                        Weight unit
                      </label>

                      <select
                        value={form.weightUnit}
                        onChange={(e) => setField('weightUnit', e.target.value)}
                        className={inputClass}
                      >
                        <option value="kg">Kilograms (kg)</option>
                        <option value="g">Grams (g)</option>
                        <option value="lb">Pounds (lb)</option>
                        <option value="oz">Ounces (oz)</option>
                      </select>
                    </div>
                  </div>
                </div>
              </section>

              {/* Options */}
              <section className={sectionClass}>
                <div className={sectionHeaderClass}>
                  <SectionTitle
                    icon={<Layers size={21} />}
                    title="Options & variations"
                    description="Create options such as Color, Material, Size, or Finish. Their combinations become individual variants."
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setOptions((previous) => [
                        ...previous,
                        newOption(),
                      ])
                    }
                    className={secondaryButtonClass}
                  >
                    <Plus size={17} />
                    Add option
                  </button>
                </div>

                <div className={sectionBodyClass}>

                  {options.length === 0 && (
                    <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 px-5 py-10 text-center">
                      <Settings2 size={30} className="mx-auto text-emerald-600" />

                      <h3 className="mt-3 text-sm font-bold text-slate-900">
                        No options added
                      </h3>

                      <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">
                        Example: add Color with Black, White, then Material with Wood, Plastic. You can price each resulting combination separately.
                      </p>
                    </div>
                  )}

                  {options.map((option, index) => (
                    <div
                      key={`option-${index}`}
                      className="rounded-2xl border border-emerald-100 bg-white p-5 sm:p-6"
                    >
                      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-sm font-extrabold text-emerald-700">
                            {index + 1}
                          </span>

                          <div>
                            <h3 className="text-sm font-bold text-slate-950">
                              Option {index + 1}
                            </h3>

                            <p className="mt-1 text-xs text-slate-500">
                              For example: Color or Material
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setOptions((previous) =>
                              previous.filter((_, i) => i !== index),
                            )
                          }
                          className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 size={15} />
                          Remove
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">

                        <div className="min-w-0">
                          <label className={labelClass}>
                            Option name
                          </label>

                          <input
                            value={option.name}
                            onChange={(e) =>
                              updateOption(index, 'name', e.target.value)
                            }
                            placeholder="e.g. Color"
                            className={inputClass}
                          />
                        </div>

                        <div className="min-w-0">
                          <label className={labelClass}>
                            Option values
                          </label>

                          <input
                            value={option.values}
                            onChange={(e) =>
                              updateOption(index, 'values', e.target.value)
                            }
                            placeholder="e.g. Black, White, Blue"
                            className={inputClass}
                          />

                          <p className="mt-2 text-xs leading-5 text-slate-500">
                            Separate values with commas.
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}

                  {options.length > 0 && (
                    <div className="rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-white p-5">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-emerald-950">
                            Generate variant combinations
                          </p>

                          <p className="mt-1.5 text-sm leading-6 text-emerald-900">
                            {combinations.length} combination{combinations.length === 1 ? '' : 's'} will be created. Existing variant prices are preserved when a combination matches.
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={generateVariants}
                          className={primaryButtonClass}
                        >
                          <WandSparkles size={17} />
                          Generate variants
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Variant pricing */}
              <section className={sectionClass}>
                <div className={sectionHeaderClass}>
                  <SectionTitle
                    icon={<Boxes size={21} />}
                    title="Variant pricing & stock"
                    description="Every color, material, or size combination can have its own selling price, SKU, barcode, and stock."
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setVariants((previous) => [
                        ...previous,
                        newVariant(form.price),
                      ])
                    }
                    className={primaryButtonClass}
                  >
                    <Plus size={17} />
                    Add variant
                  </button>
                </div>

                <div className={sectionBodyClass}>

                  {variants.length === 0 && (
                    <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 px-5 py-10 text-center">
                      <Tag size={30} className="mx-auto text-emerald-600" />

                      <h3 className="mt-3 text-sm font-bold text-slate-900">
                        No variants created yet
                      </h3>

                      <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-600">
                        Add options above and generate combinations. For example, Black / Wood can cost ₹999 while Black / Plastic costs ₹599.
                      </p>
                    </div>
                  )}

                  {variants.map((variant, index) => (
                    <article
                      key={`variant-${index}`}
                      className="min-w-0 rounded-2xl border border-emerald-100 bg-white p-5 sm:p-6"
                    >
                      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-emerald-50 pb-5">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-sm font-extrabold text-emerald-700">
                            {index + 1}
                          </span>

                          <div className="min-w-0">
                            <h3 className="break-words text-base font-bold text-slate-950">
                              {variant.title.trim() ||
                                Object.values(variant.optionValues)
                                  .filter(Boolean)
                                  .join(' / ') ||
                                `Variant ${index + 1}`}
                            </h3>

                            <p className="mt-1 text-xs leading-5 text-slate-500">
                              Variant {index + 1} of {variants.length}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setVariants((previous) =>
                              previous.filter((_, i) => i !== index),
                            )
                          }
                          className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 size={15} />
                          Remove variant
                        </button>
                      </div>

                      {Object.keys(variant.optionValues).length > 0 && (
                        <div className="mb-6 flex flex-wrap gap-2">
                          {Object.entries(variant.optionValues).map(
                            ([name, value]) => (
                              <span
                                key={name}
                                className="rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900"
                              >
                                {name}: {value}
                              </span>
                            ),
                          )}
                        </div>
                      )}

                      <div className="mb-7 grid grid-cols-1 gap-x-6 gap-y-6 md:grid-cols-2">

                        <div className="min-w-0">
                          <label className={labelClass}>
                            Variant name
                          </label>

                          <input
                            value={variant.title}
                            onChange={(e) =>
                              updateVariant(index, 'title', e.target.value)
                            }
                            placeholder="e.g. Black / Wood"
                            className={inputClass}
                          />
                        </div>

                        <div className="min-w-0">
                          <label className={labelClass}>
                            Variant SKU
                          </label>

                          <input
                            value={variant.sku}
                            onChange={(e) =>
                              updateVariant(index, 'sku', e.target.value)
                            }
                            placeholder="Unique SKU (optional)"
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="mb-5 flex items-center gap-3">
                        <span className="h-6 w-1.5 rounded-full bg-[#0CCB66]" />
                        <h4 className="text-sm font-extrabold text-slate-950">
                          Pricing for this variant
                        </h4>
                      </div>

                      <div className="grid grid-cols-1 gap-x-6 gap-y-6 md:grid-cols-2">

                        <div className="min-w-0 rounded-xl border border-emerald-100 bg-emerald-50/30 p-4">
                          <label className={labelClass}>
                            Selling price <span className="text-red-500">*</span>
                          </label>

                          <input
                            required
                            type="number"
                            min="0"
                            step="0.01"
                            value={variant.price}
                            onChange={(e) =>
                              updateVariant(index, 'price', e.target.value)
                            }
                            placeholder="Enter this variant's price"
                            className={inputClass}
                          />

                          <p className="mt-2 text-xs leading-5 text-slate-500">
                            This is the price customers pay for this exact combination.
                          </p>
                        </div>

                        <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                          <label className={labelClass}>
                            Compare-at price
                          </label>

                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={variant.compareAtPrice}
                            onChange={(e) =>
                              updateVariant(index, 'compareAtPrice', e.target.value)
                            }
                            placeholder="Original price (optional)"
                            className={inputClass}
                          />

                          <p className="mt-2 text-xs leading-5 text-slate-500">
                            Use this to show a discounted price.
                          </p>
                        </div>

                        <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                          <label className={labelClass}>
                            Cost per item
                          </label>

                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={variant.costPerItem}
                            onChange={(e) =>
                              updateVariant(index, 'costPerItem', e.target.value)
                            }
                            placeholder="Your cost (optional)"
                            className={inputClass}
                          />
                        </div>

                        <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                          <label className={labelClass}>
                            Stock quantity
                          </label>

                          <input
                            required
                            type="number"
                            min="0"
                            step="1"
                            value={variant.inventoryQuantity}
                            onChange={(e) =>
                              updateVariant(
                                index,
                                'inventoryQuantity',
                                e.target.value,
                              )
                            }
                            placeholder="0"
                            className={inputClass}
                          />
                        </div>

                        <div className="min-w-0 md:col-span-2">
                          <label className={labelClass}>
                            Variant barcode
                          </label>

                          <input
                            value={variant.barcode}
                            onChange={(e) =>
                              updateVariant(index, 'barcode', e.target.value)
                            }
                            placeholder="UPC or EAN (optional)"
                            className={inputClass}
                          />
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              {/* Specifications */}
              <section className={sectionClass}>
                <div className={sectionHeaderClass}>
                  <SectionTitle
                    icon={<Settings2 size={21} />}
                    title="Specifications"
                    description="Add details such as material, warranty, dimensions, or battery life."
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setSpecifications((previous) => [
                        ...previous,
                        newSpecification(),
                      ])
                    }
                    className={secondaryButtonClass}
                  >
                    <Plus size={17} />
                    Add specification
                  </button>
                </div>

                <div className={sectionBodyClass}>

                  {specifications.length === 0 && (
                    <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 px-5 py-8 text-center">
                      <p className="text-sm font-bold text-slate-900">
                        No specifications added
                      </p>

                      <p className="mt-2 text-sm leading-6 text-slate-600">
                        Add a name and a value, for example Material — Solid wood.
                      </p>
                    </div>
                  )}

                  {specifications.map((specification, index) => (
                    <div
                      key={`specification-${index}`}
                      className="grid min-w-0 grid-cols-1 items-end gap-x-5 gap-y-5 rounded-xl border border-emerald-100 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]"
                    >
                      <div className="min-w-0">
                        <label className={labelClass}>
                          Specification name
                        </label>

                        <input
                          value={specification.name}
                          onChange={(e) =>
                            updateSpecification(index, 'name', e.target.value)
                          }
                          placeholder="e.g. Material"
                          className={inputClass}
                        />
                      </div>

                      <div className="min-w-0">
                        <label className={labelClass}>
                          Value
                        </label>

                        <input
                          value={specification.value}
                          onChange={(e) =>
                            updateSpecification(index, 'value', e.target.value)
                          }
                          placeholder="e.g. Solid wood"
                          className={inputClass}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setSpecifications((previous) =>
                            previous.filter((_, i) => i !== index),
                          )
                        }
                        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-red-200 px-4 text-sm font-bold text-red-700 hover:bg-red-50"
                      >
                        <Trash2 size={16} />
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              {/* SEO */}
              <section className={sectionClass}>
                <div className={sectionHeaderClass}>
                  <SectionTitle
                    icon={<Search size={21} />}
                    title="Search engine listing"
                    description="Control the title, description, and URL displayed in search results."
                  />
                </div>

                <div className={sectionBodyClass}>

                  <div className="min-w-0">
                    <label className={labelClass}>
                      Meta title / SEO title
                    </label>

                    <input
                      maxLength={200}
                      value={form.seoTitle}
                      onChange={(e) => setField('seoTitle', e.target.value)}
                      placeholder="Title shown in search results"
                      className={inputClass}
                    />

                    <p className="mt-2 text-xs leading-5 text-slate-500">
                      Leave blank to use the product name.
                    </p>
                  </div>

                  <div className="min-w-0">
                    <label className={labelClass}>
                      Meta description / SEO description
                    </label>

                    <textarea
                      rows={4}
                      maxLength={500}
                      value={form.seoDescription}
                      onChange={(e) => setField('seoDescription', e.target.value)}
                      placeholder="Write a short description for search engines..."
                      className={`${inputClass} resize-y`}
                    />
                  </div>

                  <div className="rounded-xl border border-emerald-100 bg-gradient-to-br from-emerald-50/80 to-white p-5 sm:p-6">
                    <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-800">
                      Search preview
                    </p>

                    <p className="mt-3 break-words text-lg font-bold text-emerald-800">
                      {form.seoTitle.trim() ||
                        form.name ||
                        'Product title'}
                    </p>

                    <p className="mt-2 break-words text-sm leading-6 text-slate-600">
                      {form.seoDescription.trim() ||
                        form.description ||
                        'Your product description will appear here.'}
                    </p>

                    <p className="mt-2 break-all text-xs font-medium text-emerald-700">
                      {form.handle.trim()
                        ? `.../products/${form.handle.trim()}`
                        : 'Product URL'}
                    </p>
                  </div>
                </div>
              </section>

              {/* Bottom actions */}
              <div className="mb-10 mt-8 rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">

                  <button
                    type="button"
                    onClick={() => router.push('/ecommerce/products/list')}
                    className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={
                      saving ||
                      categoriesLoading ||
                      activeCategories.length === 0
                    }
                    className={primaryButtonClass}
                  >
                    {saving ? (
                      <>
                        <Loader2 size={18} className="animate-spin" />
                        {isEditing
                          ? 'Updating product...'
                          : 'Saving product...'}
                      </>
                    ) : (
                      <>
                        <Save size={18} />
                        {isEditing
                          ? 'Update product'
                          : 'Save product'}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
