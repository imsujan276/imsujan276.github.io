/* Shows the picture a person has just chosen, under the upload box.

   var p = ImagePreview(dropzoneElement);
   p.show(blob, name, "1200 × 800 px, 340 KB");
   p.clear();                                                                */
(function () {
  "use strict";

  window.ImagePreview = function (after) {
    var box = document.createElement("div");
    box.className = "picked";
    box.hidden = true;
    var img = document.createElement("img");
    img.alt = "";
    var text = document.createElement("div");
    text.className = "picked__text";
    var name = document.createElement("strong"), info = document.createElement("span");
    text.appendChild(name);
    text.appendChild(info);
    box.appendChild(img);
    box.appendChild(text);
    after.insertAdjacentElement("afterend", box);
    var url = null;

    function clear() {
      box.hidden = true;
      img.removeAttribute("src");
      if (url) URL.revokeObjectURL(url);
      url = null;
    }

    return {
      clear: clear,
      show: function (blob, title, details) {
        clear();
        url = URL.createObjectURL(blob);
        img.src = url;
        name.textContent = title;
        info.textContent = details;
        box.hidden = false;
      }
    };
  };
})();
