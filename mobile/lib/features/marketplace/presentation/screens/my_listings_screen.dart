import 'package:flutter/material.dart';

import '../../../../core/widgets/app_feedback.dart';
import '../controllers/marketplace_controller.dart';
import '../widgets/product_card.dart';
import 'create_edit_product_screen.dart';
import 'product_detail_screen.dart';

class MyListingsScreen extends StatefulWidget {
  const MyListingsScreen({
    super.key,
    required this.marketplaceController,
  });

  final MarketplaceController marketplaceController;

  @override
  State<MyListingsScreen> createState() => _MyListingsScreenState();
}

class _MyListingsScreenState extends State<MyListingsScreen> {
  @override
  void initState() {
    super.initState();
    widget.marketplaceController.addListener(_onUpdate);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.marketplaceController.loadMyProducts(refresh: true);
    });
  }

  @override
  void dispose() {
    widget.marketplaceController.removeListener(_onUpdate);
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    setState(() {});
    final isCurrent = ModalRoute.of(context)?.isCurrent ?? false;
    if (!isCurrent) return;
    final error = widget.marketplaceController.errorMessage;
    if (error != null) {
      AppFeedback.showError(context, error);
      widget.marketplaceController.clearError();
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.marketplaceController;

    return Scaffold(
      appBar: AppBar(title: const Text('My listings')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () {
          Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) => CreateEditProductScreen(
                marketplaceController: controller,
              ),
            ),
          );
        },
        icon: const Icon(Icons.add),
        label: const Text('New listing'),
      ),
      body: RefreshIndicator(
        onRefresh: () => controller.loadMyProducts(refresh: true),
        child: controller.isLoading && controller.myProducts.isEmpty
            ? const Center(child: CircularProgressIndicator())
            : controller.myProducts.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: const [
                      SizedBox(height: 120),
                      Center(child: Text('You have no listings yet.')),
                    ],
                  )
                : GridView.builder(
                    padding: const EdgeInsets.all(16),
                    gridDelegate:
                        const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      mainAxisSpacing: 12,
                      crossAxisSpacing: 12,
                      childAspectRatio: 0.68,
                    ),
                    itemCount: controller.myProducts.length,
                    itemBuilder: (context, index) {
                      final product = controller.myProducts[index];
                      return ProductCard(
                        product: product,
                        onTap: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => ProductDetailScreen(
                                productId: product.id,
                                marketplaceController: controller,
                              ),
                            ),
                          );
                        },
                      );
                    },
                  ),
      ),
    );
  }
}
