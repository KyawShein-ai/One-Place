import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/error/app_exception.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../data/market_payload.dart';
import '../../data/market_remote_data_source.dart';
import 'market_business_onboarding_screen.dart';
import 'market_subscription_payment_screen.dart';

class MarketOpenScreen extends StatefulWidget {
  const MarketOpenScreen({super.key});

  @override
  State<MarketOpenScreen> createState() => _MarketOpenScreenState();
}

class _MarketOpenScreenState extends State<MarketOpenScreen> {
  late final MarketRemoteDataSource _remote;
  int _step = 0;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _plans = [];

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
      final response = await _remote.listPlans();
      final items = asMapList(unwrapData(response));
      if (!mounted) return;
      setState(() {
        _plans = items;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = resolveErrorMessage(
          error,
          fallback: 'Unable to load Market plans.',
        );
      });
    }
  }

  Future<void> _selectPlan(Map<String, dynamic> plan) async {
    final planId = plan['id']?.toString();
    if (planId == null || planId.isEmpty) {
      AppFeedback.showError(context, 'This plan is unavailable.');
      return;
    }
    try {
      final started = await _remote.startSubscription(planId);
      final subscription = asStringKeyMap(unwrapData(started)) ?? {};
      if (subscription['id'] == null) {
        throw AppException('Unable to start checkout.');
      }
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => MarketSubscriptionPaymentScreen(
            subscription: subscription,
            plan: plan,
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(
          error,
          fallback:
              'Unable to start Market checkout. Complete seller verification first.',
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Open a Market')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    _step == 0
                        ? 'Step 1 of 2 · Business onboarding'
                        : 'Step 2 of 2 · Subscription',
                    style: theme.textTheme.titleSmall,
                  ),
                ),
                if (_step == 1)
                  TextButton(
                    onPressed: () => setState(() => _step = 0),
                    child: const Text('Back'),
                  ),
              ],
            ),
          ),
          Expanded(
            child: _step == 0
                ? MarketBusinessOnboardingScreen(
                    onContinueToPlans: () => setState(() => _step = 1),
                  )
                : _buildPlans(theme),
          ),
        ],
      ),
    );
  }

  Widget _buildPlans(ThemeData theme) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text('Grow as a Business Seller', style: theme.textTheme.headlineSmall),
        const SizedBox(height: 8),
        Text(
          'Choose a Market subscription. Prices are set by One Place. Payment success does not replace admin verification.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 16),
        if (_error != null) ...[
          Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
          const SizedBox(height: 8),
          OutlinedButton(onPressed: _load, child: const Text('Retry')),
          const SizedBox(height: 12),
        ],
        if (_plans.isEmpty && _error == null)
          const Text('No subscription plans are available right now.'),
        ..._plans.map((plan) {
          final benefits = (plan['benefits'] as List<dynamic>? ?? [])
              .map((e) => e.toString())
              .toList();
          return Card(
            margin: const EdgeInsets.only(bottom: 12),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    plan['name']?.toString() ?? 'Plan',
                    style: theme.textTheme.titleMedium,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${formatMoney((plan['price'] as num?)?.toDouble() ?? 0, plan['currency']?.toString() ?? 'MMK')} / ${plan['billingCycle']}',
                    style: theme.textTheme.titleSmall?.copyWith(
                      color: theme.colorScheme.primary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  ...benefits.map(
                    (b) => Padding(
                      padding: const EdgeInsets.only(bottom: 4),
                      child: Text('• $b'),
                    ),
                  ),
                  const SizedBox(height: 12),
                  LoadingButton(
                    label: 'Choose plan',
                    isLoading: false,
                    onPressed: () => _selectPlan(plan),
                  ),
                ],
              ),
            ),
          );
        }),
      ],
    );
  }
}
