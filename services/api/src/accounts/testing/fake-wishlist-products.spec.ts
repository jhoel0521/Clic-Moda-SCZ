import { FakeWishlistProducts } from './fake-wishlist-products.js';
import { wishlistProductsContract } from './wishlist-products.contract.js';

wishlistProductsContract('fake en memoria', () => {
  const fake = new FakeWishlistProducts();
  return {
    port: fake,
    seedProduct: async (input) => fake.seedProduct(input),
    setPublished: async (id, value) => fake.setPublished(id, value),
  };
});
