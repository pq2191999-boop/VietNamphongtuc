(() => {
  "use strict";

  const modernPhrases = {
    "thứ nhứt": "thứ nhất",
    "thiên thứ nhì": "thiên thứ hai",
    "hương đàng": "hương đảng",
    "sinh nhựt": "sinh nhật",
    "sanh nhựt": "sinh nhật",
    "sanh nhật": "sinh nhật",
    "thần hoàng": "thành hoàng",
    "tài chánh": "tài chính",
    "việc hỉ": "việc hỷ",
    "kiêng kị": "kiêng kỵ",
    "cai quát": "bao quát",
    "tấn tới": "tiến tới",
    "bực cao minh": "bậc cao minh",
    "bực đáng mặt": "bậc đáng mặt",
    "bực cao hiền": "bậc cao hiền",
    "dầu theo": "dù theo",
    "đặng mà": "để",
    "bậc lịnh phụ": "bậc lệnh phụ",
    "gia tô giáo": "Kitô giáo",
    "thiên chúa giáo": "Kitô giáo"
  };

  const standardNames = {
    "việt nam": "Việt Nam",
    "phan kế bính": "Phan Kế Bính",
    "đồng dương": "Đông Dương",
    "đông dương": "Đông Dương",
    "khai trí": "Khai Trí",
    "nam kỳ": "Nam Kỳ",
    "trung kỳ": "Trung Kỳ",
    "bắc kỳ": "Bắc Kỳ",
    "trung quốc": "Trung Quốc",
    "tam quốc": "Tam Quốc",
    "an nam": "An Nam",
    "âu châu": "Âu Châu",
    "á đông": "Á Đông",
    "thái tây": "Thái Tây",
    "thiên chúa": "Thiên Chúa",
    "lão tử": "Lão Tử",
    "thích ca": "Thích Ca",
    "mâu ni": "Mâu Ni",
    "giới tử thôi": "Giới Tử Thôi",
    "nguyệt lão": "Nguyệt Lão"
  };
  const joinSpaced = /(?<!\p{L})(việt\s*-\s*nam|phong\s*-\s*tục|phan\s*-\s*kế\s*-\s*bính|đ[ôồ]ng\s*-\s*dương|tạp\s*-\s*chí|khai\s*-\s*trí|gia\s*-\s*tộc)(?!\p{L})/giu;
  const exactWords = words => new RegExp(`(?<![\\p{L}\\p{M}])(?:${words.join("|")})(?![\\p{L}\\p{M}])`, "giu");
  const replacements = exactWords(Object.keys(modernPhrases));
  const names = exactWords(Object.keys(standardNames));
  const allCaps = text => text === text.toLocaleUpperCase("vi") && text !== text.toLocaleLowerCase("vi");
  const matchCase = (source, target) => {
    if (allCaps(source)) return target.toLocaleUpperCase("vi");
    if (/^\p{Lu}/u.test(source)) return target[0].toLocaleUpperCase("vi") + target.slice(1);
    return target;
  };

  function modernize(text) {
    return text
      .replace(joinSpaced, part => part.replace(/\s*-\s*/g, " "))
      .replace(/(?<=\p{L})-(?=\p{L})/gu, " ")
      .replace(/(?<=\p{L})\s+-\s+(?=\p{L})/gu, " – ")
      .replace(/(?<=\d)\.\s*[-–—]\s*(?=\p{L})/gu, ". ")
      .replace(/\.\s*[-–—]\s*(?=\p{L}|$)/gu, (part, offset, sentence) => offset + part.length === sentence.length ? ":" : ": ")
      .replace(replacements, match => matchCase(match, modernPhrases[match.toLocaleLowerCase("vi")]))
      .replace(names, match => {
        const name = standardNames[match.toLocaleLowerCase("vi")];
        return allCaps(match) ? name.toLocaleUpperCase("vi") : name;
      });
  }

  const chapterTitle = chapter => modernize(chapter.title).toLocaleUpperCase("vi");
  window.VNPT_EDITORIAL = { modernize, chapterTitle };
})();
