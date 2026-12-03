#!/usr/bin/env bash
#
# Promotes a page from a released version's folder to the top level, as the release workflows
# promote index-top.html. A tag built before the page existed has none; the page's release copy is
# then deleted, so the page never runs ahead of the CODAP released beside it, and the run goes on.
#
# Usage: release-top-page.sh <bucket> <prefix> <tag> <page in the version folder> <destination under the prefix>
#
# The deploy action gives a version folder's pages a one-year max-age unless they are named like
# index.html, and a plain copy keeps it, so the copy sets the released index.html's headers instead.
set -euo pipefail
bucket=$1 prefix=$2 tag=$3 page=$4 destination=$5
source_key="$prefix/version/$tag/$page"
destination_key="$prefix/$destination"
if error=$(aws s3api head-object --bucket "$bucket" --key "$source_key" 2>&1 >/dev/null); then
  aws s3 cp "s3://$bucket/$source_key" "s3://$bucket/$destination_key" \
    --metadata-directive REPLACE --content-type text/html --cache-control "no-cache, max-age=0"
# a missing key reads as a 404 only to a role that can list the bucket, as the codap role can; any
# other error fails the run rather than deleting the page
elif [[ $error == *"(404)"* ]]; then
  echo "::notice::$tag has no $page, so $destination_key is removed"
  aws s3 rm "s3://$bucket/$destination_key"
else
  echo "$error" >&2
  exit 1
fi
