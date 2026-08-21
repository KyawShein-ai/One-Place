import '../../domain/entities/category.dart';
import '../../domain/repositories/category_repository.dart';
import '../datasources/category_remote_data_source.dart';

class CategoryRepositoryImpl implements CategoryRepository {
  CategoryRepositoryImpl(this._remoteDataSource);

  final CategoryRemoteDataSource _remoteDataSource;

  @override
  Future<List<Category>> listCategories() async {
    final response = await _remoteDataSource.listCategories();
    final rawData = response['data'];
    List<dynamic> items;
    if (rawData is List) {
      items = rawData;
    } else if (rawData is Map<String, dynamic>) {
      items = rawData['items'] as List<dynamic>? ?? [];
    } else {
      items = [];
    }
    return items
        .map((e) => Category.fromJson(e as Map<String, dynamic>))
        .toList();
  }
}
