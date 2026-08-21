import '../entities/business_store.dart';
import '../entities/flash_drop_promo.dart';
import '../entities/nearby_seller.dart';
import '../entities/product.dart';
import '../entities/product_alternatives.dart';
import '../entities/product_filter.dart';
import '../entities/product_page.dart';

abstract class ProductRepository {
  Future<ProductPage> listProducts(ProductFilter filter);
  Future<Product> getProduct(String id);
  Future<ProductAlternatives> getAlternatives(String productId);
  Future<ProductPage> getMyProducts({
    int page = 1,
    int limit = 20,
    String? status,
  });
  Future<List<Product>> getNearbyProducts({
    required double longitude,
    required double latitude,
    double maxDistance = 50000,
    int limit = 20,
  });
  Future<List<NearbySeller>> getNearbySellers({
    required double longitude,
    required double latitude,
    double maxDistance = 50000,
    int limit = 10,
  });
  Future<BusinessStorePage> listBusinessStores({
    int page = 1,
    int limit = 20,
    String? category,
    String? city,
    bool verifiedOnly = false,
  });
  Future<List<FlashDropPromo>> listActiveFlashDrops({int limit = 20});
  Future<Product> createProduct(Map<String, dynamic> data);
  Future<Product> updateProduct(String id, Map<String, dynamic> data);
  Future<void> deleteProduct(String id);
  Future<String> uploadImage(String filePath);
}
