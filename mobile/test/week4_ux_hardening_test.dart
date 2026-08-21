import 'package:flutter_test/flutter_test.dart';

import 'package:one_place_mobile/core/utils/format_chat_timestamp.dart';
import 'package:one_place_mobile/features/chat/domain/entities/conversation.dart';
import 'package:one_place_mobile/features/orders/domain/entities/order.dart';
import 'package:one_place_mobile/features/payments/domain/entities/payment.dart';

void main() {
  test('otherParticipant returns the counterpart', () {
    final conversation = Conversation.fromJson({
      'id': 'c1',
      'buyerId': 'b1',
      'sellerId': 's1',
      'buyer': {
        'id': 'b1',
        'fullName': 'Buyer',
        'role': 'buyer',
        'isVerifiedSeller': false,
      },
      'seller': {
        'id': 's1',
        'fullName': 'Seller',
        'role': 'seller',
        'isVerifiedSeller': true,
        'profileImageUrl': '/uploads/s.png',
      },
      'createdAt': '2026-08-12T10:00:00.000Z',
      'updatedAt': '2026-08-12T10:00:00.000Z',
    });
    expect(conversation.otherParticipant('b1')?.fullName, 'Seller');
    expect(conversation.otherParticipant('s1')?.fullName, 'Buyer');
  });

  test('ChatMessage parses imagePaths', () {
    final message = ChatMessage.fromJson({
      'id': 'm1',
      'conversationId': 'c1',
      'senderId': 'b1',
      'type': 'image',
      'text': 'caption',
      'imagePaths': ['/uploads/a.jpg', '/uploads/b.jpg'],
      'createdAt': '2026-08-12T10:00:00.000Z',
    });
    expect(message.resolvedImagePaths, hasLength(2));
    expect(message.text, 'caption');
  });

  test('Order parses canBuyerCancel', () {
    final order = Order.fromJson({
      'id': 'o1',
      'orderNumber': 'OP-1',
      'buyerId': 'b1',
      'sellerId': 's1',
      'items': [],
      'delivery': {
        'fullName': 'Buyer',
        'phone': '09',
        'address': 'A',
        'city': 'Yangon',
      },
      'subtotal': 1,
      'total': 1,
      'currency': 'MMK',
      'paymentMethod': 'card',
      'paymentStatus': 'succeeded',
      'paymentId': 'p1',
      'transactionId': 't1',
      'status': 'shipped',
      'statusHistory': [],
      'tracking': [],
      'receiptAvailable': true,
      'canBuyerCancel': true,
      'createdAt': '2026-08-12T10:00:00.000Z',
      'updatedAt': '2026-08-12T10:00:00.000Z',
    });
    expect(order.canBuyerCancel, isTrue);
  });

  test('PaymentReceipt parses seller/buyer fields without secrets', () {
    final receipt = PaymentReceipt.fromJson({
      'issuedAt': '2026-08-12T10:00:00.000Z',
      'businessName': 'One Place',
      'orderNumber': 'OP-1',
      'lines': [
        {
          'title': 'Phone',
          'quantity': 1,
          'unitPrice': 100,
          'lineTotal': 100,
        }
      ],
      'subtotal': 100,
      'total': 100,
      'paymentMethod': 'card',
      'paymentStatus': 'succeeded',
      'sellerName': 'Seller One',
      'buyerName': 'Buyer One',
      'cardBrand': 'visa',
      'cardLast4': '1111',
    });
    expect(receipt.sellerName, 'Seller One');
    expect(receipt.cardLast4, '1111');
  });

  test('formatChatTimestamp uses today/yesterday/date forms', () {
    final now = DateTime(2026, 8, 12, 15, 30);
    expect(
      formatChatTimestamp(DateTime(2026, 8, 12, 9, 5), now: now),
      '09:05',
    );
    expect(
      formatChatTimestamp(DateTime(2026, 8, 11, 9, 5), now: now),
      'Yesterday 09:05',
    );
    expect(
      formatChatTimestamp(DateTime(2026, 8, 1, 9, 5), now: now),
      '2026-08-01 09:05',
    );
  });
}
