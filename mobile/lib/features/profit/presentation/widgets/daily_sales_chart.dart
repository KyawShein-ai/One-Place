import 'package:flutter/material.dart';

import '../../domain/entities/profit_summary.dart';

class DailySalesChart extends StatelessWidget {
  const DailySalesChart({
    super.key,
    required this.points,
    required this.currency,
  });

  final List<DailySalesPoint> points;
  final String currency;

  @override
  Widget build(BuildContext context) {
    if (points.isEmpty) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 24),
        child: Center(child: Text('No daily sales in this period.')),
      );
    }

    final maxSales = points.fold<double>(0, (m, p) => p.sales > m ? p.sales : m);
    final theme = Theme.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          height: 140,
          child: CustomPaint(
            painter: _BarChartPainter(
              values: points.map((p) => p.sales).toList(growable: false),
              color: theme.colorScheme.primary,
              trackColor: theme.colorScheme.surfaceContainerHighest,
            ),
            child: const SizedBox.expand(),
          ),
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: Text(
                points.first.date,
                style: theme.textTheme.labelSmall,
              ),
            ),
            Text(
              points.last.date,
              style: theme.textTheme.labelSmall,
              textAlign: TextAlign.end,
            ),
          ],
        ),
        if (maxSales <= 0)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              'No paid sales in this period ($currency).',
              style: theme.textTheme.bodySmall,
            ),
          ),
      ],
    );
  }
}

class _BarChartPainter extends CustomPainter {
  _BarChartPainter({
    required this.values,
    required this.color,
    required this.trackColor,
  });

  final List<double> values;
  final Color color;
  final Color trackColor;

  @override
  void paint(Canvas canvas, Size size) {
    if (values.isEmpty) return;
    final max = values.fold<double>(0, (m, v) => v > m ? v : m);
    final barWidth = size.width / (values.length * 1.6);
    final gap = barWidth * 0.6;
    final paint = Paint()..color = color;
    final track = Paint()..color = trackColor;

    for (var i = 0; i < values.length; i++) {
      final x = i * (barWidth + gap) + gap / 2;
      final height = max <= 0 ? 0.0 : (values[i] / max) * size.height;
      final trackRect = Rect.fromLTWH(x, 0, barWidth, size.height);
      canvas.drawRRect(
        RRect.fromRectAndRadius(trackRect, const Radius.circular(3)),
        track,
      );
      if (height <= 0) continue;
      final bar = Rect.fromLTWH(x, size.height - height, barWidth, height);
      canvas.drawRRect(
        RRect.fromRectAndRadius(bar, const Radius.circular(3)),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _BarChartPainter oldDelegate) {
    return oldDelegate.values != values || oldDelegate.color != color;
  }
}
