import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../data/datasources/review_remote_data_source.dart';

class ProductReviewsSection extends StatefulWidget {
  const ProductReviewsSection({super.key, required this.productId});

  final String productId;

  @override
  State<ProductReviewsSection> createState() => _ProductReviewsSectionState();
}

class _ProductReviewsSectionState extends State<ProductReviewsSection> {
  late final ReviewRemoteDataSource _remote;
  final _comment = TextEditingController();
  bool _loading = true;
  bool _saving = false;
  String? _error;
  Map<String, dynamic> _data = {};

  @override
  void initState() {
    super.initState();
    _remote = ReviewRemoteDataSource(AppDependencies.apiClient);
    _load();
  }

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final payload = await _remote.getProductReviews(widget.productId);
      final data = payload['data'];
      if (!mounted) return;
      setState(() {
        _data = data is Map<String, dynamic> ? data : {};
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error =
            resolveErrorMessage(error, fallback: 'Unable to load reviews.');
      });
    }
  }

  Future<void> _react(String? reaction) async {
    if (_saving) return;
    setState(() => _saving = true);
    try {
      await _remote.setReaction(
          productId: widget.productId, reaction: reaction);
      await _load();
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Unable to save reaction.'),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _submitComment() async {
    final text = _comment.text.trim();
    if (text.isEmpty || _saving) return;
    setState(() => _saving = true);
    try {
      await _remote.addComment(productId: widget.productId, comment: text);
      _comment.clear();
      await _load();
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Unable to post comment.'),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final likeCount = (_data['likeCount'] as num?)?.toInt() ?? 0;
    final unlikeCount = (_data['unlikeCount'] as num?)?.toInt() ?? 0;
    final commentCount = (_data['commentCount'] as num?)?.toInt() ?? 0;
    final summary = _data['summary'] is Map
        ? Map<String, dynamic>.from(_data['summary'] as Map)
        : const <String, dynamic>{};
    final verifiedCommentCount =
        (summary['verifiedCommentCount'] as num?)?.toInt() ?? 0;
    final ownerReplyCount = (summary['ownerReplyCount'] as num?)?.toInt() ?? 0;
    final positiveShare = (summary['positiveShare'] as num?)?.toDouble();
    final canReview = _data['canReview'] == true;
    final canComment = _data['canComment'] == true || canReview;
    final myReaction = (_data['myReview'] as Map?)?['reaction']?.toString();
    final comments = (_data['comments'] as List?) ?? const [];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Reviews', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        if (_loading)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 12),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_error != null)
          Text(_error!)
        else ...[
          Text(
            'Only buyers who purchased this product can review it.',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: 8),
          Text(
            [
              '$likeCount likes',
              '$unlikeCount unlikes',
              '$commentCount comments',
              if (verifiedCommentCount > 0)
                '$verifiedCommentCount verified',
              if (ownerReplyCount > 0) '$ownerReplyCount owner replies',
              if (positiveShare != null)
                '${(positiveShare * 100).round()}% positive',
            ].join(' · '),
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 12),
          if (canReview) ...[
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(88, 48),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  onPressed: _saving
                      ? null
                      : () => _react(myReaction == 'like' ? null : 'like'),
                  child: Text(myReaction == 'like' ? 'Liked' : 'Like'),
                ),
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(88, 48),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  onPressed: _saving
                      ? null
                      : () => _react(myReaction == 'unlike' ? null : 'unlike'),
                  child: Text(myReaction == 'unlike' ? 'Unliked' : 'Unlike'),
                ),
              ],
            ),
            const SizedBox(height: 12),
          ],
          if (canComment) ...[
            TextField(
              controller: _comment,
              minLines: 2,
              maxLines: 4,
              decoration: InputDecoration(
                labelText: 'Comment',
                hintText: canReview
                    ? 'Write a comment after purchase'
                    : 'Reply as the product owner',
              ),
            ),
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton(
                onPressed: _saving ? null : _submitComment,
                child: const Text('Submit'),
              ),
            ),
          ] else
            Text(
              'Review unavailable. Purchase this product to like, unlike, or comment.',
              style: theme.textTheme.bodySmall,
            ),
          const SizedBox(height: 16),
          if (comments.isEmpty)
            Text('No comments yet.', style: theme.textTheme.bodySmall)
          else
            ...comments.whereType<Map>().map((raw) {
              final item = Map<String, dynamic>.from(raw);
              final created =
                  DateTime.tryParse(item['createdAt']?.toString() ?? '');
              return Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      item['reviewerName']?.toString() ?? 'Buyer',
                      style: theme.textTheme.titleSmall,
                    ),
                    if (item['isOwner'] == true)
                      Text(
                        'Owner',
                        style: theme.textTheme.labelMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: theme.colorScheme.primary,
                        ),
                      )
                    else if (item['verifiedPurchase'] == true)
                      Text(
                        'Verified purchase',
                        style: theme.textTheme.labelMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: theme.colorScheme.primary,
                        ),
                      ),
                    Text(item['body']?.toString() ?? ''),
                    if (created != null)
                      Text(
                        '${created.toLocal().toString().split(' ').first}  ${created.toLocal().hour.toString().padLeft(2, '0')}:${created.toLocal().minute.toString().padLeft(2, '0')}',
                        style: theme.textTheme.bodySmall,
                      ),
                  ],
                ),
              );
            }),
        ],
      ],
    );
  }
}
