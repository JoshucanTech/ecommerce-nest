import { Injectable } from '@nestjs/common';

interface CartItemForCalculation {
  id: string;
  quantity: number;
  product: {
    id: string;
    name: string;
    slug: string;
    shortDescription: string | null;
    images: string[];
    price: number;
    discountPrice: number | null;
    vendorId: string;
    vendor: { id: string; businessName: string; slug: string } | null;
    flashSaleItems: {
      discountPercentage: number;
      flashSale: { isActive: boolean } | null;
    }[];
  };
  productVariant: {
    id: string;
    color: string | null;
    size: string | null;
    price: number;
    discountPrice: number | null;
  } | null;
}

@Injectable()
export class CartCalculatorService {
  calculateCartItemPrice(item: CartItemForCalculation) {
    const basePrice = item.productVariant?.price ?? item.product.price;
    const discountPrice =
      item.productVariant?.discountPrice ?? item.product.discountPrice;
    const price = discountPrice || basePrice;

    // Ensure flashSaleItems array exists before calling find
    const _flashSaleItems = item.product.flashSaleItems || [];
    const activeFlashSale = _flashSaleItems.find(
      (fsi) => fsi.flashSale?.isActive,
    );
    const flashSalePrice = activeFlashSale
      ? price * (1 - activeFlashSale.discountPercentage / 100)
      : null;

    return flashSalePrice ?? price;
  }

  calculateCartTotals(items: CartItemForCalculation[]) {
    const processedItems = items.map((item) => {
      const finalPrice = this.calculateCartItemPrice(item);

      return {
        id: item.id,
        quantity: item.quantity,
        product: {
          id: item.product.id,
          name: item.product.name,
          slug: item.product.slug,
          shortDescription: item.product.shortDescription,
          images: item.product.images?.slice(0, 1) ?? [],
          price: item.product.price,
          discountPrice: item.product.discountPrice ?? null,
          vendorId: item.product.vendorId,
          vendor: item.product.vendor,
        },
        originalPrice: item.productVariant?.price ?? item.product.price,
        variant: item.productVariant
          ? {
              id: item.productVariant.id,
              color: item.productVariant.color,
              size: item.productVariant.size,
              price: item.productVariant.price,
              discountPrice: item.productVariant.discountPrice,
            }
          : null,
        finalPrice,
      };
    });

    // Calculate subtotal based on final prices
    const subtotal = processedItems.reduce(
      (sum, item) => sum + item.finalPrice * item.quantity,
      0,
    );

    return {
      items: processedItems,
      itemCount: processedItems.reduce((sum, item) => sum + item.quantity, 0),
      subtotal,
    };
  }
}
