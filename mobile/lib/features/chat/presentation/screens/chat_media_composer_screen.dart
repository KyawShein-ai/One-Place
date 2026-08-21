import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

class ChatMediaComposerResult {
  const ChatMediaComposerResult({
    required this.paths,
    this.text,
  });

  final List<String> paths;
  final String? text;
}

class ChatMediaComposerScreen extends StatefulWidget {
  const ChatMediaComposerScreen({
    super.key,
    required this.initialPaths,
  });

  final List<String> initialPaths;
  static const int maxImages = 3;

  @override
  State<ChatMediaComposerScreen> createState() =>
      _ChatMediaComposerScreenState();
}

class _ChatMediaComposerScreenState extends State<ChatMediaComposerScreen> {
  late final List<String> _paths;
  final _textController = TextEditingController();
  final _picker = ImagePicker();
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _paths = List<String>.from(
      widget.initialPaths.take(ChatMediaComposerScreen.maxImages),
    );
  }

  @override
  void dispose() {
    _textController.dispose();
    super.dispose();
  }

  Future<void> _addMore() async {
    if (_paths.length >= ChatMediaComposerScreen.maxImages) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('You can send up to 3 images.')),
      );
      return;
    }
    final remaining = ChatMediaComposerScreen.maxImages - _paths.length;
    final picked = await _picker.pickMultiImage(imageQuality: 85);
    if (!mounted || picked.isEmpty) return;
    final extras = picked.map((e) => e.path).toList();
    if (extras.length > remaining) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('You can send up to 3 images.')),
      );
    }
    setState(() {
      _paths.addAll(extras.take(remaining));
    });
  }

  void _removeAt(int index) {
    setState(() => _paths.removeAt(index));
    if (_paths.isEmpty && mounted) {
      Navigator.of(context).pop();
    }
  }

  void _send() {
    if (_sending || _paths.isEmpty) return;
    setState(() => _sending = true);
    final text = _textController.text.trim();
    Navigator.of(context).pop(
      ChatMediaComposerResult(
        paths: List<String>.from(_paths),
        text: text.isEmpty ? null : text,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Send images'),
        actions: [
          TextButton(
            onPressed: _sending ? null : () => Navigator.of(context).pop(),
            child: const Text('Cancel'),
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                SizedBox(
                  height: 140,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: _paths.length +
                        (_paths.length < ChatMediaComposerScreen.maxImages
                            ? 1
                            : 0),
                    separatorBuilder: (_, __) => const SizedBox(width: 12),
                    itemBuilder: (context, index) {
                      if (index >= _paths.length) {
                        return InkWell(
                          onTap: _addMore,
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            width: 120,
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(
                                color: theme.colorScheme.outlineVariant,
                              ),
                            ),
                            child: const Center(
                              child: Icon(Icons.add_photo_alternate_outlined),
                            ),
                          ),
                        );
                      }
                      return Stack(
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(12),
                            child: Image.file(
                              File(_paths[index]),
                              width: 120,
                              height: 140,
                              fit: BoxFit.cover,
                            ),
                          ),
                          Positioned(
                            top: 4,
                            right: 4,
                            child: Material(
                              color: Colors.black54,
                              shape: const CircleBorder(),
                              child: InkWell(
                                customBorder: const CircleBorder(),
                                onTap: () => _removeAt(index),
                                child: const Padding(
                                  padding: EdgeInsets.all(4),
                                  child: Icon(
                                    Icons.close,
                                    size: 16,
                                    color: Colors.white,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      );
                    },
                  ),
                ),
                const SizedBox(height: 20),
                TextField(
                  controller: _textController,
                  minLines: 2,
                  maxLines: 5,
                  decoration: const InputDecoration(
                    labelText: 'Add a message (optional)',
                    border: OutlineInputBorder(),
                  ),
                ),
              ],
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              child: FilledButton.icon(
                onPressed: _sending || _paths.isEmpty ? null : _send,
                icon: const Icon(Icons.send),
                label: Text('Send ${_paths.length} image${_paths.length == 1 ? '' : 's'}'),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
