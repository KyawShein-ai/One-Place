import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/app/app.dart';

void main() {
  testWidgets('renders login screen when auto restore is disabled',
      (tester) async {
    await tester.pumpWidget(const OnePlaceApp(autoRestoreSession: false));
    await tester.pump();

    expect(find.text('One Place Login'), findsOneWidget);
    expect(find.text('Login'), findsOneWidget);
  });
}
