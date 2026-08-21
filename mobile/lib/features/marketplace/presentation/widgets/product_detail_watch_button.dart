import 'package:flutter/material.dart';

class ProductDetailWatchButton extends StatelessWidget {
  const ProductDetailWatchButton({
    super.key,
    required this.isWatched,
    required this.onPressed,
  });

  final bool isWatched;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      key: const Key('listing-watch-toggle'),
      tooltip: isWatched ? 'Unwatch listing' : 'Watch listing',
      onPressed: onPressed,
      icon: Icon(
        isWatched ? Icons.visibility : Icons.visibility_outlined,
      ),
    );
  }
}
