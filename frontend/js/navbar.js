const navToggle = document.getElementById("nav-toggle");
const navMenu = document.querySelector(".nav-elements");

navToggle.addEventListener("click", () => {

    const isOpen = navMenu.classList.toggle("active");

    navToggle.setAttribute("aria-expanded", isOpen);

    navToggle.setAttribute(
        "aria-label",
        isOpen ? "Close navigation menu" : "Open navigation menu"
    );

});