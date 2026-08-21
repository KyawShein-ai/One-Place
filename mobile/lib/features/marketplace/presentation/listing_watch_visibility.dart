bool showListingWatchControl({
  required bool isAuthenticated,
  required bool isListingOwner,
}) =>
    isAuthenticated && !isListingOwner;
