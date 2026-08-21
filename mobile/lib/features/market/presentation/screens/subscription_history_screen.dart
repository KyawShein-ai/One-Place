import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../orders/presentation/screens/receipt_screen.dart';
import '../../../payments/domain/entities/payment.dart';
import '../../data/market_payload.dart';
import '../../data/market_remote_data_source.dart';

class SubscriptionHistoryScreen extends StatefulWidget {
  const SubscriptionHistoryScreen({super.key});

  @override
  State<SubscriptionHistoryScreen> createState() =>
      _SubscriptionHistoryScreenState();
}

class _SubscriptionHistoryScreenState extends State<SubscriptionHistoryScreen> {
  late final MarketRemoteDataSource _remote;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _items = [];

  @override
  void initState() {
    super.initState();
    _remote = MarketRemoteDataSource(
      AppDependencies.apiClient,
      AppDependencies.sessionManager,
    );
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final response = await _remote.listSubscriptions();
      final data = asStringKeyMap(unwrapData(response));
      final items = asMapList(data?['items']);
      if (!mounted) return;
      setState(() {
        _items = items;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = resolveErrorMessage(
          error,
          fallback: 'Unable to load subscription history.',
        );
      });
    }
  }

  Future<void> _openReceipt(Map<String, dynamic> item) async {
    final id = item['id']?.toString();
    final status = item['status']?.toString();
    if (id == null || status == 'pending' || status == 'draft') {
      AppFeedback.showError(context, 'Receipt is not available yet.');
      return;
    }
    try {
      final response = await _remote.getSubscriptionReceipt(id);
      final data = asStringKeyMap(unwrapData(response));
      if (!mounted || data == null) return;
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => ReceiptScreen(
            receipt: PaymentReceipt.fromJson(data),
            transactionId: data['transactionId']?.toString(),
            orderNumber: data['orderNumber']?.toString(),
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Receipt is not available yet.'),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Subscription history')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(_error!),
                      const SizedBox(height: 12),
                      FilledButton(onPressed: _load, child: const Text('Retry')),
                    ],
                  ),
                )
              : _items.isEmpty
                  ? const Center(child: Text('No subscriptions yet.'))
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        padding: const EdgeInsets.all(16),
                        itemCount: _items.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (context, index) {
                          final item = _items[index];
                          final amount =
                              (item['amount'] as num?)?.toDouble() ?? 0;
                          final currency =
                              item['currency']?.toString() ?? 'MMK';
                          final status = item['status']?.toString() ?? '—';
                          final plan =
                              item['planName']?.toString() ?? 'Market plan';
                          final cycle =
                              item['billingCycle']?.toString() ?? '—';
                          final txn =
                              item['transactionId']?.toString() ?? '—';
                          final start = item['startsAt']?.toString() ?? '—';
                          final end = item['endsAt']?.toString() ?? '—';
                          return Card(
                            child: ListTile(
                              title: Text(plan),
                              subtitle: Text(
                                [
                                  '$cycle · ${formatMoney(amount, currency)}',
                                  'Status: $status',
                                  'Txn: $txn',
                                  'Start: $start',
                                  'End: $end',
                                ].join('\n'),
                              ),
                              isThreeLine: true,
                              trailing: const Icon(Icons.receipt_long_outlined),
                              onTap: () => _openReceipt(item),
                            ),
                          );
                        },
                      ),
                    ),
    );
  }
}
