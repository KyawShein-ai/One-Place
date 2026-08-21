import '../../domain/repositories/watch_repository.dart';
import '../datasources/watch_remote_data_source.dart';

class WatchRepositoryImpl implements WatchRepository {
  WatchRepositoryImpl(this._remoteDataSource);

  final WatchRemoteDataSource _remoteDataSource;

  @override
  Future<void> addWatch(String productId) {
    return _remoteDataSource.addWatch(productId);
  }

  @override
  Future<void> removeWatch(String productId) {
    return _remoteDataSource.removeWatch(productId);
  }
}
