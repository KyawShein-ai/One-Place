abstract class WatchRepository {
  Future<void> addWatch(String productId);
  Future<void> removeWatch(String productId);
}
