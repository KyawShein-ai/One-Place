import '../../../../core/network/api_client.dart';

class ReviewRemoteDataSource {
  ReviewRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> getProductReviews(String productId) {
    return _client.get('/reviews/products/$productId', authenticated: false);
  }

  Future<Map<String, dynamic>> setReaction({
    required String productId,
    required String? reaction,
  }) {
    return _client.put(
      '/reviews/products/$productId/reaction',
      authenticated: true,
      body: {'reaction': reaction},
    );
  }

  Future<Map<String, dynamic>> addComment({
    required String productId,
    required String comment,
  }) {
    return _client.post(
      '/reviews/products/$productId/comments',
      authenticated: true,
      body: {'comment': comment},
    );
  }
}
