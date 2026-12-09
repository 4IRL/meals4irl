import { Product, ProductBarcodeMove, ProductCreate, ProductUpdate } from "@/types/MealPlanTypes";
import { APIError, BaseAPI } from "./baseAPI";

class ProductsAPI extends BaseAPI {
    async createProduct(product: ProductCreate): Promise<Product> {
        return this.request<Product>('/product', {
            method: 'POST',
            body: JSON.stringify(product),
        });
    }

    async getProducts(): Promise<Product[]> {
        return this.request<Product[]>('/products/');
    }

    async getProduct(productId: number): Promise<Product> {
        return this.request<Product>(`/product/${productId}`);
    }

    // The scan flow's first call after a detection. Unknown barcodes are an
    // expected outcome (they open the create-product form), so 404 maps to
    // null instead of throwing; every other failure still propagates.
    async getProductByBarcode(barcode: string): Promise<Product | null> {
        // Empty barcode can only mean "no product" — skip the doomed request.
        // Dot-only barcodes ("." / "..") get the same treatment: dots survive
        // encodeURIComponent, so they'd become dot path segments and URL
        // normalization would retarget the request.
        const trimmed = barcode.trim();
        if (!trimmed || /^\.+$/.test(trimmed)) return null;
        try {
            return await this.request<Product>(`/product/by_barcode/${encodeURIComponent(trimmed)}`);
        } catch (error) {
            if (error instanceof APIError && error.status === 404) return null;
            throw error;
        }
    }

    // PUT is a partial update — see ProductUpdate for null-vs-omit semantics.
    async updateProduct(productId: number, product: ProductUpdate): Promise<Product> {
        return this.request<Product>(`/product/${productId}`, {
            method: 'PUT',
            body: JSON.stringify(product),
        });
    }

    // Moves the barcode onto this product, clearing it from any other owner.
    async moveBarcode(productId: number, body: ProductBarcodeMove): Promise<Product> {
        return this.request<Product>(`/product/${productId}/barcode`, {
            method: 'POST',
            body: JSON.stringify(body),
        });
    }

    async deleteProduct(productId: number): Promise<Product> {
        return this.request<Product>(`/product/${productId}`, {
            method: 'DELETE',
        });
    }
}

export const productsAPI = new ProductsAPI();
