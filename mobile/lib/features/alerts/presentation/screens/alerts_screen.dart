import 'package:flutter/material.dart';

import '../../../../core/widgets/app_feedback.dart';
import '../../../home/presentation/screens/home_shell_screen.dart';
import '../../../marketplace/presentation/controllers/marketplace_controller.dart';
import '../../../marketplace/presentation/widgets/recommended_for_you_section.dart';
import '../../domain/entities/buyer_alert.dart';
import '../controllers/alerts_controller.dart';
import 'create_edit_alert_screen.dart';

class AlertsScreen extends StatefulWidget {
  const AlertsScreen({
    super.key,
    required this.alertsController,
    required this.marketplaceController,
  });

  final AlertsController alertsController;
  final MarketplaceController marketplaceController;

  @override
  State<AlertsScreen> createState() => _AlertsScreenState();
}

class _AlertsScreenState extends State<AlertsScreen>
    with WidgetsBindingObserver {
  bool _initialLoadRequested = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.alertsController.addListener(_onUpdate);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.alertsController.removeListener(_onUpdate);
    super.dispose();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!ActiveTabScope.of(context) || _initialLoadRequested) return;
    _initialLoadRequested = true;
    widget.alertsController.loadAlerts(refresh: true);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        mounted &&
        ActiveTabScope.of(context)) {
      widget.alertsController.loadAlerts(refresh: true);
    }
  }

  void _onUpdate() {
    if (!mounted) return;
    setState(() {});
    final error = widget.alertsController.errorMessage;
    if (error != null) {
      AppFeedback.showError(context, error);
      widget.alertsController.clearError();
    }
  }

  Future<void> _openEditor({BuyerAlert? alert}) async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => CreateEditAlertScreen(
          alertsController: widget.alertsController,
          marketplaceController: widget.marketplaceController,
          alert: alert,
        ),
      ),
    );
    await widget.alertsController.loadAlerts(refresh: true);
  }

  Future<void> _confirmDelete(String id) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete alert'),
        content: const Text('This alert will stop matching new listings.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Delete')),
        ],
      ),
    );
    if (confirmed == true) {
      await widget.alertsController.deleteAlert(id);
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.alertsController;
    final alerts = controller.alerts;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Buyer alerts'),
        actions: [
          IconButton(
            tooltip: 'Notification settings',
            onPressed: () {
              AppFeedback.showSuccess(
                context,
                'Enable notifications in system settings to receive matches.',
              );
            },
            icon: const Icon(Icons.notifications_outlined),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openEditor(),
        icon: const Icon(Icons.add_alert),
        label: const Text('New alert'),
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          await Future.wait([
            controller.loadAlerts(refresh: true),
            widget.marketplaceController.loadActiveFlashDrops(),
          ]);
        },
        child: controller.isLoading && alerts.isEmpty
            ? ListView(
                children: const [
                  SizedBox(height: 160),
                  Center(child: CircularProgressIndicator()),
                ],
              )
            : alerts.isEmpty
                ? ListView(
                    padding: const EdgeInsets.fromLTRB(0, 24, 0, 96),
                    children: [
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 24),
                        child: Column(
                          children: [
                            const SizedBox(height: 48),
                            Icon(
                              Icons.notifications_active_outlined,
                              size: 56,
                              color: Theme.of(context).colorScheme.primary,
                            ),
                            const SizedBox(height: 16),
                            Text(
                              'No alerts yet',
                              textAlign: TextAlign.center,
                              style: Theme.of(context).textTheme.titleLarge,
                            ),
                            const SizedBox(height: 8),
                            const Text(
                              'Create a buyer alert to get notified when matching products are listed.',
                              textAlign: TextAlign.center,
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 28),
                      RecommendedForYouSection(
                        marketplaceController: widget.marketplaceController,
                      ),
                    ],
                  )
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(0, 12, 0, 96),
                    itemCount: alerts.length + 1,
                    separatorBuilder: (context, index) => SizedBox(
                      height: index >= alerts.length - 1 ? 16 : 8,
                    ),
                    itemBuilder: (context, index) {
                      if (index >= alerts.length) {
                        return RecommendedForYouSection(
                          marketplaceController: widget.marketplaceController,
                        );
                      }
                      final alert = alerts[index];
                      return Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        child: Card(
                          child: ListTile(
                            title: Text(alert.name),
                            subtitle: Text(
                              [
                                alert.query,
                                if (alert.category != null)
                                  'Category: ${alert.category}',
                                if (alert.minPrice != null ||
                                    alert.maxPrice != null)
                                  'Price: ${alert.minPrice?.toStringAsFixed(0) ?? '0'} – ${alert.maxPrice?.toStringAsFixed(0) ?? '∞'}',
                                'Matches: ${alert.matchCount}',
                                alert.isActive ? 'Active' : 'Paused',
                                alert.notifyEnabled
                                    ? 'Notify on'
                                    : 'Notify off',
                              ].join('\n'),
                            ),
                            isThreeLine: true,
                            trailing: PopupMenuButton<String>(
                              onSelected: (value) {
                                if (value == 'edit') {
                                  _openEditor(alert: alert);
                                }
                                if (value == 'delete') {
                                  _confirmDelete(alert.id);
                                }
                              },
                              itemBuilder: (_) => const [
                                PopupMenuItem(
                                    value: 'edit', child: Text('Edit')),
                                PopupMenuItem(
                                    value: 'delete', child: Text('Delete')),
                              ],
                            ),
                            onTap: () => _openEditor(alert: alert),
                          ),
                        ),
                      );
                    },
                  ),
      ),
    );
  }
}
