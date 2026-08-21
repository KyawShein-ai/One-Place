import 'package:flutter/material.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../reports/domain/repositories/report_repository.dart';

const productReportReasons = <({String value, String label})>[
  (value: 'scam_or_fraud', label: 'Scam or fraud'),
  (value: 'counterfeit', label: 'Counterfeit'),
  (value: 'prohibited_item', label: 'Prohibited item'),
  (value: 'misleading_listing', label: 'Misleading listing'),
  (value: 'inappropriate_content', label: 'Inappropriate content'),
  (value: 'wrong_product', label: 'Wrong product'),
  (value: 'other', label: 'Other'),
];

Future<bool> showProductReportDialog({
  required BuildContext context,
  required String productId,
  required ReportRepository reportRepository,
}) async {
  final submitted = await showDialog<bool>(
    context: context,
    builder: (context) => ProductReportDialog(
      productId: productId,
      reportRepository: reportRepository,
    ),
  );
  return submitted == true;
}

class ProductReportDialog extends StatefulWidget {
  const ProductReportDialog({
    super.key,
    required this.productId,
    required this.reportRepository,
  });

  final String productId;
  final ReportRepository reportRepository;

  @override
  State<ProductReportDialog> createState() => _ProductReportDialogState();
}

class _ProductReportDialogState extends State<ProductReportDialog> {
  String? _reason;
  final _details = TextEditingController();
  bool _submitting = false;

  @override
  void dispose() {
    _details.dispose();
    super.dispose();
  }

  bool get _detailsRequired => _reason == 'other';

  bool get _canSubmit {
    if (_submitting || _reason == null) return false;
    if (_detailsRequired && _details.text.trim().length < 10) return false;
    return true;
  }

  Future<void> _submit() async {
    if (!_canSubmit) return;
    setState(() => _submitting = true);
    try {
      final trimmed = _details.text.trim();
      await widget.reportRepository.reportProduct(
        productId: widget.productId,
        reason: _reason!,
        details: trimmed.isEmpty ? null : trimmed,
      );
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      setState(() => _submitting = false);
      AppFeedback.showError(context, resolveErrorMessage(error));
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Report listing'),
      content: SizedBox(
        width: 420,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              RadioGroup<String>(
                groupValue: _reason,
                onChanged: (value) {
                  if (_submitting) return;
                  setState(() => _reason = value);
                },
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    for (final reason in productReportReasons)
                      RadioListTile<String>(
                        key: Key('report-reason-${reason.value}'),
                        title: Text(reason.label),
                        value: reason.value,
                        enabled: !_submitting,
                      ),
                  ],
                ),
              ),
              TextField(
                key: const Key('report-details'),
                controller: _details,
                enabled: !_submitting,
                maxLength: 1000,
                minLines: 2,
                maxLines: 4,
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  labelText: _detailsRequired
                      ? 'Details (required)'
                      : 'Details (optional)',
                ),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _submitting ? null : () => Navigator.of(context).pop(false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          key: const Key('report-submit'),
          onPressed: _canSubmit ? _submit : null,
          child: _submitting
              ? const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Text('Submit'),
        ),
      ],
    );
  }
}
