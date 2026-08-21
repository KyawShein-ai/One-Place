class ChatUserPublic {
  const ChatUserPublic({
    required this.id,
    required this.fullName,
    this.profileImageUrl,
    required this.role,
    required this.isVerifiedSeller,
  });

  final String id;
  final String fullName;
  final String? profileImageUrl;
  final String role;
  final bool isVerifiedSeller;

  factory ChatUserPublic.fromJson(Map<String, dynamic> json) {
    return ChatUserPublic(
      id: json['id'] as String? ?? '',
      fullName: json['fullName'] as String? ?? '',
      profileImageUrl: json['profileImageUrl'] as String?,
      role: json['role'] as String? ?? 'buyer',
      isVerifiedSeller: json['isVerifiedSeller'] as bool? ?? false,
    );
  }
}

class ChatProductContext {
  const ChatProductContext({
    required this.id,
    required this.title,
    this.image,
  });

  final String id;
  final String title;
  final String? image;

  factory ChatProductContext.fromJson(Map<String, dynamic> json) {
    return ChatProductContext(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      image: json['image'] as String?,
    );
  }
}

class Conversation {
  const Conversation({
    required this.id,
    required this.buyerId,
    required this.sellerId,
    this.productId,
    this.orderId,
    this.buyer,
    this.seller,
    this.product,
    this.lastMessageAt,
    this.lastMessagePreview,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String buyerId;
  final String sellerId;
  final String? productId;
  final String? orderId;
  final ChatUserPublic? buyer;
  final ChatUserPublic? seller;
  final ChatProductContext? product;
  final DateTime? lastMessageAt;
  final String? lastMessagePreview;
  final DateTime createdAt;
  final DateTime updatedAt;

  ChatUserPublic? otherParticipant(String currentUserId) {
    if (currentUserId == buyerId) return seller;
    if (currentUserId == sellerId) return buyer;
    return seller ?? buyer;
  }

  factory Conversation.fromJson(Map<String, dynamic> json) {
    final lastAt = json['lastMessageAt'] as String?;
    final buyerJson = json['buyer'];
    final sellerJson = json['seller'];
    final productJson = json['product'];
    return Conversation(
      id: json['id'] as String? ?? '',
      buyerId: json['buyerId'] as String? ?? '',
      sellerId: json['sellerId'] as String? ?? '',
      productId: json['productId'] as String?,
      orderId: json['orderId'] as String?,
      buyer: buyerJson is Map<String, dynamic>
          ? ChatUserPublic.fromJson(buyerJson)
          : null,
      seller: sellerJson is Map<String, dynamic>
          ? ChatUserPublic.fromJson(sellerJson)
          : null,
      product: productJson is Map<String, dynamic>
          ? ChatProductContext.fromJson(productJson)
          : null,
      lastMessageAt: lastAt != null ? DateTime.tryParse(lastAt) : null,
      lastMessagePreview: json['lastMessagePreview'] as String?,
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ??
          DateTime.now(),
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }
}

class ConversationPage {
  const ConversationPage({
    required this.items,
    required this.total,
    required this.page,
    required this.limit,
    required this.totalPages,
  });

  final List<Conversation> items;
  final int total;
  final int page;
  final int limit;
  final int totalPages;

  bool get hasNextPage => page < totalPages;

  factory ConversationPage.fromJson(Map<String, dynamic> json) {
    return ConversationPage(
      items: (json['items'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(Conversation.fromJson)
          .toList(),
      total: (json['total'] as num?)?.toInt() ?? 0,
      page: (json['page'] as num?)?.toInt() ?? 1,
      limit: (json['limit'] as num?)?.toInt() ?? 20,
      totalPages: (json['totalPages'] as num?)?.toInt() ?? 0,
    );
  }
}

class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.conversationId,
    required this.senderId,
    required this.type,
    this.text,
    this.imagePath,
    this.imagePaths,
    this.clientMessageId,
    required this.createdAt,
  });

  final String id;
  final String conversationId;
  final String senderId;
  final String type;
  final String? text;
  final String? imagePath;
  final List<String>? imagePaths;
  final String? clientMessageId;
  final DateTime createdAt;

  bool get isImage => type == 'image';

  List<String> get resolvedImagePaths {
    if (imagePaths != null && imagePaths!.isNotEmpty) return imagePaths!;
    if (imagePath != null && imagePath!.isNotEmpty) return [imagePath!];
    return const [];
  }

  factory ChatMessage.fromJson(Map<String, dynamic> json) {
    final paths = (json['imagePaths'] as List<dynamic>? ?? [])
        .whereType<String>()
        .toList();
    final single = json['imagePath'] as String?;
    return ChatMessage(
      id: json['id'] as String? ?? '',
      conversationId: json['conversationId'] as String? ?? '',
      senderId: json['senderId'] as String? ?? '',
      type: json['type'] as String? ?? 'text',
      text: json['text'] as String?,
      imagePath: single ?? (paths.isNotEmpty ? paths.first : null),
      imagePaths: paths.isNotEmpty
          ? paths
          : (single != null ? [single] : null),
      clientMessageId: json['clientMessageId'] as String?,
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }
}
