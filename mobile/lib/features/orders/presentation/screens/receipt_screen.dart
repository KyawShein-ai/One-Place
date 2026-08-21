import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:gal/gal.dart';
import 'package:image/image.dart' as img;
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../marketplace/domain/entities/product.dart';
import '../../../payments/domain/entities/payment.dart';

class ReceiptScreen extends StatefulWidget {
  const ReceiptScreen({
    super.key,
    this.receipt,
    this.orderNumber,
    this.transactionId,
  });

  final PaymentReceipt? receipt;
  final String? orderNumber;
  final String? transactionId;

  @override
  State<ReceiptScreen> createState() => _ReceiptScreenState();
}

class _ReceiptScreenState extends State<ReceiptScreen> {
  final _boundaryKey = GlobalKey();
  bool _saving = false;

  Future<void> _saveToGallery({required bool asJpeg}) async {
    if (_saving || widget.receipt == null) return;
    setState(() => _saving = true);
    try {
      final boundary = _boundaryKey.currentContext?.findRenderObject()
          as RenderRepaintBoundary?;
      if (boundary == null) {
        throw Exception('Receipt is not ready to export.');
      }
      final image = await boundary.toImage(pixelRatio: 3);
      final pngBytes = await image.toByteData(format: ui.ImageByteFormat.png);
      if (pngBytes == null) {
        throw Exception('Unable to render receipt image.');
      }
      final pngList = pngBytes.buffer.asUint8List();
      final dir = await getTemporaryDirectory();
      final stamp = DateTime.now().millisecondsSinceEpoch;
      late final File file;
      if (asJpeg) {
        final decoded = img.decodeImage(pngList);
        if (decoded == null) {
          throw Exception('Unable to encode receipt.');
        }
        final jpg = img.encodeJpg(decoded, quality: 92);
        file = File(p.join(dir.path, 'one_place_receipt_$stamp.jpg'));
        await file.writeAsBytes(jpg);
      } else {
        file = File(p.join(dir.path, 'one_place_receipt_$stamp.png'));
        await file.writeAsBytes(pngList);
      }

      final hasAccess = await Gal.hasAccess(toAlbum: true);
      if (!hasAccess) {
        final granted = await Gal.requestAccess(toAlbum: true);
        if (!granted) {
          if (!mounted) return;
          AppFeedback.showError(
            context,
            'Gallery permission is required to save the receipt.',
          );
          return;
        }
      }

      await Gal.putImage(file.path, album: 'One Place');
      if (!mounted) return;
      AppFeedback.showSuccess(context, 'Receipt saved to Gallery.');
    } on GalException catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        error.type.message.isNotEmpty
            ? error.type.message
            : 'Unable to save receipt to Gallery.',
      );
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(context, 'Unable to save receipt to Gallery.');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _showSaveOptions() {
    showModalBottomSheet<void>(
      context: context,
      builder: (context) {
        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.image_outlined),
                title: const Text('Save as PNG'),
                onTap: () {
                  Navigator.pop(context);
                  _saveToGallery(asJpeg: false);
                },
              ),
              ListTile(
                leading: const Icon(Icons.photo_outlined),
                title: const Text('Save as JPG'),
                onTap: () {
                  Navigator.pop(context);
                  _saveToGallery(asJpeg: true);
                },
              ),
            ],
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final data = widget.receipt;
    final orderNumber = widget.orderNumber ?? data?.orderNumber ?? '';
    final transactionId = widget.transactionId ?? data?.transactionId ?? '';

    return Scaffold(
      appBar: AppBar(
        title: const Text('Receipt'),
        actions: [
          if (data != null)
            IconButton(
              onPressed: _saving ? null : _showSaveOptions,
              icon: _saving
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.download_outlined),
              tooltip: 'Save to Gallery',
            ),
        ],
      ),
      body: data == null
          ? const Center(child: Text('Receipt is not available.'))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                RepaintBoundary(
                  key: _boundaryKey,
                  child: Material(
                    color: theme.colorScheme.surface,
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: _ReceiptDocument(
                        data: data,
                        orderNumber: orderNumber,
                        transactionId: transactionId,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: _saving ? null : _showSaveOptions,
                  icon: const Icon(Icons.photo_library_outlined),
                  label: Text(_saving ? 'Saving…' : 'Save to Gallery'),
                ),
              ],
            ),
    );
  }
}

class _ReceiptDocument extends StatelessWidget {
  const _ReceiptDocument({
    required this.data,
    required this.orderNumber,
    required this.transactionId,
  });

  final PaymentReceipt data;
  final String orderNumber;
  final String transactionId;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final currency = data.currency ?? 'MMK';
    final paymentLabel = data.paymentMethod == 'card' ? 'Card' : 'Mobile wallet';
    final cardBits = [
      if (data.cardBrand != null && data.cardBrand!.isNotEmpty) data.cardBrand!,
      if (data.cardLast4 != null && data.cardLast4!.isNotEmpty)
        '•••• ${data.cardLast4}',
    ].join(' ');

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('One Place', style: theme.textTheme.headlineSmall),
        const SizedBox(height: 4),
        Text(
          'Payment receipt',
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const Divider(height: 28),
        _sectionTitle(context, 'Store / Seller'),
        Text(data.sellerName?.isNotEmpty == true
            ? data.sellerName!
            : data.businessName),
        const SizedBox(height: 16),
        _sectionTitle(context, 'Buyer'),
        Text(data.buyerName?.isNotEmpty == true
            ? data.buyerName!
            : (data.delivery?.fullName ?? '—')),
        if ((data.buyerPhone ?? data.delivery?.phone)?.isNotEmpty == true)
          Text(data.buyerPhone ?? data.delivery!.phone),
        const SizedBox(height: 16),
        _sectionTitle(context, 'Order'),
        Text('Order $orderNumber'),
        Text('Date ${data.issuedAt.toLocal()}'),
        if (data.orderStatus != null && data.orderStatus!.isNotEmpty)
          Text('Status ${formatOrderStatus(data.orderStatus!)}'),
        const SizedBox(height: 16),
        _sectionTitle(context, 'Products'),
        ...data.lines.map(
          (line) => Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Text(
                    [
                      line.title,
                      if (line.selectedOptions.isNotEmpty)
                        formatSelectedOptions(line.selectedOptions),
                      'Qty ${line.quantity} × ${formatMoney(line.unitPrice, currency)}',
                    ].join('\n'),
                  ),
                ),
                Text(formatMoney(line.lineTotal, currency)),
              ],
            ),
          ),
        ),
        const Divider(height: 24),
        _sectionTitle(context, 'Payment'),
        Text('Method $paymentLabel'),
        if (cardBits.isNotEmpty) Text(cardBits),
        if (data.mobileWallet != null && data.mobileWallet!.isNotEmpty)
          Text('Wallet ${data.mobileWallet}'),
        if (transactionId.isNotEmpty) Text('Reference $transactionId'),
        Text('Status ${formatOrderStatus(data.paymentStatus)}'),
        const SizedBox(height: 8),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Subtotal'),
            Text(formatMoney(data.subtotal, currency)),
          ],
        ),
        const SizedBox(height: 6),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Total', style: theme.textTheme.titleMedium),
            Text(
              formatMoney(data.total, currency),
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
        if (data.delivery != null) ...[
          const SizedBox(height: 16),
          _sectionTitle(context, 'Delivery'),
          Text(data.delivery!.address),
          Text(
            [
              data.delivery!.township,
              data.delivery!.city,
            ].where((e) => e != null && e.isNotEmpty).join(', '),
          ),
        ],
        const Divider(height: 28),
        Text(
          'One Place · Generated ${DateTime.now().toLocal()}',
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
      ],
    );
  }

  Widget _sectionTitle(BuildContext context, String title) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Text(
        title,
        style: Theme.of(context).textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
      ),
    );
  }
}

Future<void> openReceiptOrWarn(
  BuildContext context, {
  required Future<PaymentReceipt?> Function() loader,
}) async {
  final receipt = await loader();
  if (!context.mounted) return;
  if (receipt == null) {
    AppFeedback.showError(context, 'Receipt is not available yet.');
    return;
  }
  await Navigator.of(context).push(
    MaterialPageRoute(builder: (_) => ReceiptScreen(receipt: receipt)),
  );
}
