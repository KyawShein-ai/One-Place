import 'dart:async';
import 'dart:collection';
import 'dart:io';
import 'dart:ui';

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:http/http.dart';
import 'package:http/retry.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

/// Persistent Carto Voyager tile reuse for the Store map.
///
/// Uses existing `http` + `path_provider` instead of `flutter_map_cache`
/// (that package needs dio + a FutureBuilder spinner, which delays first paint).
class StoreTileDiskCache {
  StoreTileDiskCache._();

  static final StoreTileDiskCache instance = StoreTileDiskCache._();

  static const ttl = Duration(days: 14);
  static const maxBytes = 48 * 1024 * 1024;

  Directory? _dir;
  Future<Directory?>? _ready;
  bool _cleaning = false;
  int _writes = 0;

  /// Creates the cache directory without blocking map first paint.
  Future<void> ensureReady() {
    _ready ??= _open();
    return _ready!.then((_) {});
  }

  Future<Directory?> _open() async {
    if (kIsWeb) return null;
    try {
      final root = await getTemporaryDirectory();
      final dir = Directory(p.join(root.path, 'store_map_tiles'));
      if (!await dir.exists()) {
        await dir.create(recursive: true);
      }
      _dir = dir;
      unawaited(_cleanup());
      return dir;
    } catch (_) {
      _dir = null;
      return null;
    }
  }

  String fileName({
    required TileCoordinates coordinates,
    required bool retina,
  }) {
    final z = coordinates.z;
    final x = coordinates.x;
    final y = coordinates.y;
    final retinaKey = retina ? '2x' : '1x';
    return 'voyager_${z}_${x}_${y}_$retinaKey.bin';
  }

  Future<Uint8List?> read(String fileName) async {
    try {
      final dir = _dir ?? await (_ready ?? _open());
      if (dir == null) return null;
      final file = File(p.join(dir.path, fileName));
      if (!await file.exists()) return null;
      final stat = await file.stat();
      if (DateTime.now().difference(stat.modified) > ttl) {
        unawaited(file.delete());
        return null;
      }
      final bytes = await file.readAsBytes();
      if (!_isRasterTile(bytes)) {
        unawaited(file.delete());
        return null;
      }
      return bytes;
    } catch (_) {
      return null;
    }
  }

  Future<void> write(String fileName, Uint8List bytes) async {
    if (!_isRasterTile(bytes)) return;
    try {
      final dir = _dir ?? await (_ready ?? _open());
      if (dir == null) return;
      final dest = File(p.join(dir.path, fileName));
      final tmp = File('${dest.path}.tmp');
      await tmp.writeAsBytes(bytes, flush: true);
      try {
        if (await dest.exists()) {
          await dest.delete();
        }
        await tmp.rename(dest.path);
      } catch (_) {
        try {
          await tmp.delete();
        } catch (_) {}
      }
      _writes += 1;
      if (_writes >= 24) {
        _writes = 0;
        unawaited(_cleanup());
      }
    } catch (_) {
      // Disk-full / permission failures must never break the map.
    }
  }

  Future<void> _cleanup() async {
    if (_cleaning) return;
    final dir = _dir;
    if (dir == null) return;
    _cleaning = true;
    try {
      final now = DateTime.now();
      final files = <File>[];
      await for (final entity in dir.list(followLinks: false)) {
        if (entity is! File) continue;
        if (entity.path.endsWith('.tmp')) {
          try {
            await entity.delete();
          } catch (_) {}
          continue;
        }
        try {
          final stat = await entity.stat();
          if (now.difference(stat.modified) > ttl) {
            await entity.delete();
            continue;
          }
          files.add(entity);
        } catch (_) {}
      }

      var total = 0;
      final sized = <({File file, int size, DateTime modified})>[];
      for (final file in files) {
        try {
          final stat = await file.stat();
          total += stat.size;
          sized.add((file: file, size: stat.size, modified: stat.modified));
        } catch (_) {}
      }
      if (total <= maxBytes) return;
      sized.sort((a, b) => a.modified.compareTo(b.modified));
      final target = (maxBytes * 0.8).floor();
      for (final entry in sized) {
        if (total <= target) break;
        try {
          await entry.file.delete();
          total -= entry.size;
        } catch (_) {}
      }
    } catch (_) {
    } finally {
      _cleaning = false;
    }
  }
}

class StoreCachedTileProvider extends TileProvider {
  StoreCachedTileProvider({
    super.headers,
    BaseClient? httpClient,
  }) : _httpClient = httpClient ?? RetryClient(Client());

  final BaseClient _httpClient;
  final _tilesInProgress = HashMap<TileCoordinates, Completer<void>>();

  @override
  ImageProvider getImage(TileCoordinates coordinates, TileLayer options) {
    return _StoreCachedTileImage(
      url: getTileUrl(coordinates, options),
      cacheKey: StoreTileDiskCache.instance.fileName(
        coordinates: coordinates,
        retina: options.resolvedRetinaMode != RetinaMode.disabled,
      ),
      headers: headers,
      httpClient: _httpClient,
      startedLoading: () => _tilesInProgress[coordinates] = Completer(),
      finishedLoadingBytes: () {
        _tilesInProgress[coordinates]?.complete();
        _tilesInProgress.remove(coordinates);
      },
    );
  }

  @override
  Future<void> dispose() async {
    if (_tilesInProgress.isNotEmpty) {
      await Future.wait(_tilesInProgress.values.map((c) => c.future));
    }
    _httpClient.close();
    super.dispose();
  }
}

@immutable
class _StoreCachedTileImage extends ImageProvider<_StoreCachedTileImage> {
  const _StoreCachedTileImage({
    required this.url,
    required this.cacheKey,
    required this.headers,
    required this.httpClient,
    required this.startedLoading,
    required this.finishedLoadingBytes,
  });

  final String url;
  final String cacheKey;
  final Map<String, String> headers;
  final BaseClient httpClient;
  final void Function() startedLoading;
  final void Function() finishedLoadingBytes;

  @override
  ImageStreamCompleter loadImage(
    _StoreCachedTileImage key,
    ImageDecoderCallback decode,
  ) {
    return MultiFrameImageStreamCompleter(
      codec: _load(decode),
      scale: 1,
      debugLabel: url,
      informationCollector: () => [
        DiagnosticsProperty('URL', url),
        DiagnosticsProperty('Cache key', cacheKey),
      ],
    );
  }

  Future<Codec> _load(ImageDecoderCallback decode) async {
    startedLoading();
    try {
      final cached = await StoreTileDiskCache.instance.read(cacheKey);
      if (cached != null) {
        return decode(await ImmutableBuffer.fromUint8List(cached));
      }
      final bytes = await _fetch();
      unawaited(StoreTileDiskCache.instance.write(cacheKey, bytes));
      return decode(await ImmutableBuffer.fromUint8List(bytes));
    } catch (error) {
      scheduleMicrotask(() => PaintingBinding.instance.imageCache.evict(this));
      rethrow;
    } finally {
      finishedLoadingBytes();
    }
  }

  Future<Uint8List> _fetch() async {
    final response = await httpClient.get(Uri.parse(url), headers: headers);
    if (response.statusCode != 200) {
      throw ClientException(
        'Tile HTTP ${response.statusCode}',
        Uri.parse(url),
      );
    }
    final type = (response.headers['content-type'] ?? '').toLowerCase();
    if (type.contains('html') ||
        type.contains('json') ||
        type.contains('text/')) {
      throw ClientException('Tile was not an image', Uri.parse(url));
    }
    final bytes = response.bodyBytes;
    if (!_isRasterTile(bytes)) {
      throw ClientException(
          'Tile payload was not a raster image', Uri.parse(url));
    }
    return bytes;
  }

  @override
  SynchronousFuture<_StoreCachedTileImage> obtainKey(
    ImageConfiguration configuration,
  ) {
    return SynchronousFuture(this);
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is _StoreCachedTileImage &&
          url == other.url &&
          cacheKey == other.cacheKey);

  @override
  int get hashCode => Object.hash(url, cacheKey);
}

bool _isRasterTile(Uint8List bytes) {
  if (bytes.length < 32) return false;
  if (bytes[0] == 0x3C || bytes[0] == 0x7B) return false;
  // PNG
  if (bytes[0] == 0x89 &&
      bytes[1] == 0x50 &&
      bytes[2] == 0x4E &&
      bytes[3] == 0x47) {
    return true;
  }
  // JPEG
  if (bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) {
    return true;
  }
  // GIF
  if (bytes[0] == 0x47 && bytes[1] == 0x49 && bytes[2] == 0x46) {
    return true;
  }
  // WebP
  if (bytes.length >= 12 &&
      bytes[0] == 0x52 &&
      bytes[1] == 0x49 &&
      bytes[8] == 0x57 &&
      bytes[9] == 0x45) {
    return true;
  }
  return false;
}
