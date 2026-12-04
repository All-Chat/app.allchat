/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { getServerSession } from 'next-auth'

import { connectDB } from '@/lib/mongodb'
import { authOptions } from '@/lib/auth'
import User from '@/models/User'
import Product from '@/models/Product'

export const dynamic = 'force-dynamic'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(
  request: NextRequest,
  { params }: RouteContext,
) {
  try {
    await connectDB()

    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return new NextResponse('Unauthorized', {
        status: 401,
      })
    }

    const user: any = await User.findById(
      session.user.id,
    ).lean()

    if (!user) {
      return new NextResponse('Unauthorized', {
        status: 401,
      })
    }

    const { id } = await params

    if (!mongoose.isValidObjectId(id)) {
      return new NextResponse('Not found', {
        status: 404,
      })
    }

    const tenantId = user.isTenant
      ? user.tenantId || user._id
      : user.parentTenantId || null

    const filter: any = {
      _id: id,
      userId: user._id,
    }

    if (tenantId) {
      filter.tenantId = tenantId
    }

    const product: any = await Product.findOne(filter)
      .select('images')
      .lean()

    const index = Math.max(
      0,
      Number(
        request.nextUrl.searchParams.get('index') || 0,
      ),
    )

    const imageData = product?.images?.[index]?.data

    if (!imageData) {
      return new NextResponse('Not found', {
        status: 404,
      })
    }

    const match = String(imageData).match(
      /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/,
    )

    if (!match) {
      return new NextResponse('Invalid image', {
        status: 415,
      })
    }

    const imageBuffer = Buffer.from(
      match[2],
      'base64',
    )

    return new NextResponse(imageBuffer, {
      headers: {
        'Content-Type': match[1],
        'Cache-Control': 'private, max-age=3600',
      },
    })
  } catch {
    return new NextResponse('Unable to load image', {
      status: 500,
    })
  }
}