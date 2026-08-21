import 'dart:async';

import 'package:flutter/material.dart';

import '../../domain/entities/flash_drop_promo.dart';
import 'product_network_image.dart';

class FlashDropStrip extends StatefulWidget {
  const FlashDropStrip({
    super.key,
    required this.items,
    required this.onTap,
    this.title = 'Flash Drops',
    this.showLiveBadge = true,
  });

  final List<FlashDropPromo> items;
  final ValueChanged<FlashDropPromo> onTap;
  final String title;
  final bool showLiveBadge;

  @override
  State<FlashDropStrip> createState() => _FlashDropStripState();
}

class _FlashDropStripState extends State<FlashDropStrip> {
  Timer? _timer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncTimer();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _syncTimer() {
    final shouldTick = TickerMode.valuesOf(context).enabled;
    if (shouldTick) {
      _timer ??= Timer.periodic(const Duration(seconds: 1), (_) {
        if (mounted) setState(() {});
      });
    } else {
      _timer?.cancel();
      _timer = null;
    }
  }

  String _countdown(DateTime? endsAt) {
    if (endsAt == null) return '';
    final remaining = endsAt.difference(DateTime.now());
    if (remaining.isNegative) return 'Ended';
    final hours = remaining.inHours;
    final minutes = remaining.inMinutes.remainder(60);
    final seconds = remaining.inSeconds.remainder(60);
    final hh = hours.toString().padLeft(2, '0');
    final mm = minutes.toString().padLeft(2, '0');
    final ss = seconds.toString().padLeft(2, '0');
    return '$hh:$mm:$ss left';
  }

  @override
  Widget build(BuildContext context) {
    final live = widget.items.where((item) => item.isLive).toList();
    if (live.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
          child: Row(
            children: [
              Icon(Icons.bolt, color: theme.colorScheme.primary),
              const SizedBox(width: 6),
              Text(
                widget.title,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w800,
                ),
              ),
              if (widget.showLiveBadge) ...[
                const SizedBox(width: 8),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.primaryContainer,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    'Active',
                    style: theme.textTheme.labelSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
        SizedBox(
          height: 168,
          child: ListView.separated(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            scrollDirection: Axis.horizontal,
            itemCount: live.length,
            separatorBuilder: (_, __) => const SizedBox(width: 12),
            itemBuilder: (context, index) {
              final item = live[index];
              return _FlashDropCard(
                item: item,
                countdown: _countdown(item.endsAt),
                onTap: () => widget.onTap(item),
              );
            },
          ),
        ),
        const SizedBox(height: 8),
      ],
    );
  }
}

class _FlashDropCard extends StatelessWidget {
  const _FlashDropCard({
    required this.item,
    required this.countdown,
    required this.onTap,
  });

  final FlashDropPromo item;
  final String countdown;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Ink(
        width: 260,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          color: theme.colorScheme.surfaceContainerHighest,
        ),
        child: Row(
          children: [
            SizedBox(
              width: 96,
              height: double.infinity,
              child: ProductNetworkImage(
                url: item.productImage,
                borderRadius: const BorderRadius.horizontal(
                  left: Radius.circular(14),
                ),
              ),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(10, 10, 10, 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      item.productTitle?.isNotEmpty == true
                          ? item.productTitle!
                          : 'Flash Drop',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 4),
                    if (item.flashPrice != null) ...[
                      if (item.originalPrice != null &&
                          item.originalPrice != item.flashPrice)
                        Text(
                          item.originalPrice!.toStringAsFixed(0),
                          style: theme.textTheme.bodySmall?.copyWith(
                            decoration: TextDecoration.lineThrough,
                          ),
                        ),
                      Text(
                        item.flashPrice!.toStringAsFixed(0),
                        style: theme.textTheme.titleMedium?.copyWith(
                          color: theme.colorScheme.primary,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      if (item.discountPercent != null)
                        Text(
                          '${item.discountPercent}% OFF',
                          style: theme.textTheme.labelSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                    ] else if (item.productPrice != null)
                      Text(
                        item.productPrice!.toStringAsFixed(0),
                        style: theme.textTheme.titleMedium?.copyWith(
                          color: theme.colorScheme.primary,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    if (item.sellerName?.isNotEmpty == true)
                      Text(
                        item.sellerName!,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall,
                      ),
                    const Spacer(),
                    Text(
                      countdown,
                      style: theme.textTheme.labelMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
